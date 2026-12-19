mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["eu-north-1a", "eu-north-1b"] }
  }
  mock_data "aws_caller_identity" {
    defaults = { arn = "arn:aws:iam::123456789012:user/student" }
  }
}
mock_provider "random" {}
mock_provider "archive" {}
variables {
  email = "example@example.org"
}
run "limits_and_isolation" {
  command = plan
  assert {
    condition     = aws_appautoscaling_target.api.min_capacity == 1 && aws_appautoscaling_target.api.max_capacity == 3
    error_message = "Unexpected ECS capacity limits"
  }
  assert {
    condition     = !aws_db_instance.db.publicly_accessible && length(aws_subnet.private) == 2
    error_message = "The database must stay private"
  }
  assert {
    condition     = aws_lb_target_group.api.health_check[0].path == "/health" && length(local.graphs) == 5
    error_message = "Unexpected dashboard or health check"
  }
  assert {
    condition = (
      aws_appautoscaling_policy.requests.target_tracking_scaling_policy_configuration[0].target_value == 600 &&
      aws_appautoscaling_policy.requests.target_tracking_scaling_policy_configuration[0].scale_out_cooldown == 60 &&
      aws_appautoscaling_policy.requests.target_tracking_scaling_policy_configuration[0].scale_in_cooldown == 180
    )
    error_message = "Scaling target or cooldown differs from AUTOSCALING.md"
  }
  assert {
    condition = (
      aws_cloudwatch_metric_alarm.full.metric_name == "RunningTaskCount" &&
      aws_cloudwatch_metric_alarm.full.threshold == aws_appautoscaling_target.api.max_capacity &&
      aws_sns_topic_subscription.email.protocol == "email" &&
      aws_cloudwatch_metric_alarm.full.actions_enabled
    )
    error_message = "Check the capacity alarm and email channel"
  }
}
