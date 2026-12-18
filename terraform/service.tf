resource "aws_ecr_repository" "api" {
  name         = "study-shelf"
  force_delete = true
  depends_on   = [aws_budgets_budget.lab]
}
resource "terraform_data" "first_image" {
  triggers_replace = [aws_ecr_repository.api.repository_url]
  provisioner "local-exec" {
    working_dir = ".."
    interpreter = ["bash", "-c"]
    command     = "bash scripts/image.sh"
    environment = { ECR = aws_ecr_repository.api.repository_url, AWS_REGION = var.region }
  }
}
resource "aws_lb" "web" {
  name               = "shelf-alb"
  load_balancer_type = "application"
  security_groups    = [aws_security_group.sg["alb"].id]
  subnets            = aws_subnet.public[*].id
  depends_on         = [aws_route_table_association.web]
}
resource "aws_lb_target_group" "api" {
  port                 = 8080
  protocol             = "HTTP"
  vpc_id               = aws_vpc.lab.id
  target_type          = "ip"
  deregistration_delay = 20
  health_check {
    path                = "/health"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.web.arn
  port              = 80
  protocol          = "HTTP"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}
resource "aws_ecs_cluster" "lab" {
  name = "study-shelf"
  setting {
    name  = "containerInsights"
    value = "enhanced"
  }
  depends_on = [aws_budgets_budget.lab]
}
resource "aws_cloudwatch_log_group" "api" {
  name              = "/ecs/study-shelf"
  retention_in_days = 3
  depends_on        = [aws_budgets_budget.lab]
}
resource "aws_iam_role" "execution" {
  name               = "shelf-execution"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "ecs-tasks.amazonaws.com" } }] })
  depends_on         = [aws_budgets_budget.lab]
}
resource "aws_iam_role_policy_attachment" "ecs" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}
resource "aws_ssm_parameter" "password" {
  name       = "/study-shelf/db-password"
  type       = "SecureString"
  value      = random_password.db.result
  depends_on = [aws_budgets_budget.lab]
}
resource "aws_iam_role_policy" "secret" {
  role   = aws_iam_role.execution.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = "ssm:GetParameters", Resource = aws_ssm_parameter.password.arn }] })
}
resource "aws_ecs_task_definition" "api" {
  family                   = "study-shelf"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.execution.arn
  container_definitions = jsonencode([{
    name             = "api", image = "${aws_ecr_repository.api.repository_url}:initial", essential = true,
    portMappings     = [{ containerPort = 8080 }],
    environment      = [for k, v in merge(local.pg, { HOST = "0.0.0.0", NODE_EXTRA_CA_CERTS = "/srv/rds.pem" }) : { name = k, value = v }],
    secrets          = [{ name = "PGPASSWORD", valueFrom = aws_ssm_parameter.password.arn }],
    logConfiguration = { logDriver = "awslogs", options = { "awslogs-group" = aws_cloudwatch_log_group.api.name, "awslogs-region" = var.region, "awslogs-stream-prefix" = "api" } }
  }])
  depends_on = [terraform_data.first_image]
}
resource "aws_ecs_service" "api" {
  name                              = "shelf-api"
  cluster                           = aws_ecs_cluster.lab.id
  task_definition                   = aws_ecs_task_definition.api.arn
  launch_type                       = "FARGATE"
  desired_count                     = 1
  health_check_grace_period_seconds = 60
  wait_for_steady_state             = true
  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.sg["app"].id]
    assign_public_ip = true
  }
  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 8080
  }
  lifecycle { ignore_changes = [desired_count, task_definition] }
  depends_on = [aws_lb_listener.http, aws_iam_role_policy_attachment.ecs, aws_iam_role_policy.secret, aws_vpc_security_group_ingress_rule.hop, aws_vpc_security_group_egress_rule.aws]
}
output "url" { value = "http://${aws_lb.web.dns_name}" }
