resource "aws_appautoscaling_target" "api" {
  resource_id        = "service/${aws_ecs_cluster.lab.name}/${aws_ecs_service.api.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
  min_capacity       = 1
  max_capacity       = 3
}
resource "aws_appautoscaling_policy" "requests" {
  name               = "requests-per-task"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.api.resource_id
  scalable_dimension = aws_appautoscaling_target.api.scalable_dimension
  service_namespace  = aws_appautoscaling_target.api.service_namespace
  target_tracking_scaling_policy_configuration {
    target_value       = 600
    scale_out_cooldown = 60
    scale_in_cooldown  = 180
    predefined_metric_specification {
      predefined_metric_type = "ALBRequestCountPerTarget"
      resource_label         = "${aws_lb.web.arn_suffix}/${aws_lb_target_group.api.arn_suffix}"
    }
  }
}
resource "aws_sns_topic" "alerts" {
  name       = "study-shelf-alerts"
  depends_on = [aws_budgets_budget.lab]
}
resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.email
}
locals {
  cluster = aws_ecs_cluster.lab.name
  service = aws_ecs_service.api.name
  dims    = { ClusterName = local.cluster, ServiceName = local.service }
  lb      = aws_lb.web.arn_suffix
  graphs = [
    { title = "1. Tasks (desired / running)", metrics = [
      ["ECS/ContainerInsights", "DesiredTaskCount", "ClusterName", local.cluster, "ServiceName", local.service, { stat = "Maximum" }],
    ["ECS/ContainerInsights", "RunningTaskCount", "ClusterName", local.cluster, "ServiceName", local.service, { stat = "Maximum" }]] },
    { title = "2. CPU (%)", metrics = [["AWS/ECS", "CPUUtilization", "ClusterName", local.cluster, "ServiceName", local.service, { stat = "Average" }]] },
    { title = "3. Requests / minute and requests per target", metrics = [
      ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", local.lb, { stat = "Sum" }],
    ["AWS/ApplicationELB", "RequestCountPerTarget", "TargetGroup", aws_lb_target_group.api.arn_suffix, "LoadBalancer", local.lb, { stat = "Sum" }]] },
    { title = "4. Target latency p95 (s)", metrics = [["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", local.lb, { stat = "p95" }]] },
    { title = "5. HTTP 5xx / minute", metrics = [
      ["AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", "LoadBalancer", local.lb, { stat = "Sum" }],
    ["AWS/ApplicationELB", "HTTPCode_ELB_5XX_Count", "LoadBalancer", local.lb, { stat = "Sum" }]] }
  ]
}
resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = "StudyShelf"
  dashboard_body = jsonencode({ widgets = [for i, g in local.graphs : {
    type       = "metric", x = (i % 2) * 12, y = floor(i / 2) * 6, width = i == 4 ? 24 : 12, height = 6,
    properties = merge(g, { view = "timeSeries", region = var.region, period = 60 }, i == 2 ? { annotations = { horizontal = [{ value = 600, label = "Target / task" }] } } : {})
  }] })
}
resource "aws_cloudwatch_metric_alarm" "full" {
  alarm_name          = "StudyShelf-AtCapacity"
  namespace           = "ECS/ContainerInsights"
  metric_name         = "RunningTaskCount"
  dimensions          = local.dims
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 1
  threshold           = aws_appautoscaling_target.api.max_capacity
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "missing"
  actions_enabled     = true
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}
