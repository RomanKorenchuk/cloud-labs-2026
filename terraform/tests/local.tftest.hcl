mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["eu-central-1a", "eu-central-1b"] }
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
}
