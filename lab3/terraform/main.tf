variable "database" {
  type      = map(string)
  sensitive = true
}
variable "subnets" { type = list(string) }
variable "app_sg" { type = string }
resource "random_password" "api" {
  length  = 40
  special = false
}
resource "aws_sqs_queue" "dead" {
  name                      = "greenhouse-dead"
  message_retention_seconds = 604800
}
resource "aws_sqs_queue" "events" {
  name                       = "greenhouse-events"
  visibility_timeout_seconds = 120
  redrive_policy             = jsonencode({ deadLetterTargetArn = aws_sqs_queue.dead.arn, maxReceiveCount = 3 })
}
locals {
  handlers = { ingest = "ingest.handler", process = "store.processBatch", history = "store.history" }
}
data "archive_file" "code" {
  type        = "zip"
  source_dir  = "${path.module}/../functions"
  output_path = "${path.root}/greenhouse.zip"
}
resource "aws_iam_role" "function" {
  for_each = local.handlers
  name     = "greenhouse-${each.key}"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "lambda.amazonaws.com" }
  }] })
}
resource "aws_iam_role_policy_attachment" "base" {
  for_each   = local.handlers
  role       = aws_iam_role.function[each.key].name
  policy_arn = each.key == "ingest" ? "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" : "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}
resource "aws_iam_role_policy" "queue" {
  for_each = { ingest = ["sqs:SendMessage"], process = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:ChangeMessageVisibility"] }
  role     = aws_iam_role.function[each.key].name
  policy   = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = each.value, Resource = aws_sqs_queue.events.arn }] })
}
resource "aws_cloudwatch_log_group" "fn" {
  for_each          = local.handlers
  name              = "/aws/lambda/greenhouse-${each.key}"
  retention_in_days = 3
}
resource "aws_lambda_function" "fn" {
  for_each         = local.handlers
  function_name    = "greenhouse-${each.key}"
  role             = aws_iam_role.function[each.key].arn
  handler          = each.value
  runtime          = "nodejs24.x"
  filename         = data.archive_file.code.output_path
  source_code_hash = data.archive_file.code.output_base64sha256
  timeout          = 15
  memory_size      = 256
  dynamic "vpc_config" {
    for_each = each.key == "ingest" ? [] : [1]
    content {
      subnet_ids         = var.subnets
      security_group_ids = [var.app_sg]
    }
  }
  environment {
    variables = merge(
      each.key == "ingest" ? { QUEUE_URL = aws_sqs_queue.events.url } : var.database,
      each.key == "process" ? {} : { API_KEY = random_password.api.result }
    )
  }
  depends_on = [aws_iam_role_policy_attachment.base, aws_iam_role_policy.queue, aws_cloudwatch_log_group.fn]
}
resource "aws_lambda_event_source_mapping" "batch" {
  event_source_arn                   = aws_sqs_queue.events.arn
  function_name                      = aws_lambda_function.fn["process"].arn
  batch_size                         = 10
  maximum_batching_window_in_seconds = 1
  function_response_types            = ["ReportBatchItemFailures"]
  scaling_config { maximum_concurrency = 4 }
}
resource "aws_apigatewayv2_api" "http" {
  name          = "greenhouse"
  protocol_type = "HTTP"
}
resource "aws_apigatewayv2_stage" "live" {
  api_id      = aws_apigatewayv2_api.http.id
  name        = "$default"
  auto_deploy = true
  default_route_settings {
    throttling_rate_limit  = 180
    throttling_burst_limit = 220
  }
}
locals {
  routes = { ingest = "POST /ingest", history = "GET /sensors/{sensor_id}/history" }
}
resource "aws_apigatewayv2_integration" "api" {
  for_each               = local.routes
  api_id                 = aws_apigatewayv2_api.http.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.fn[each.key].invoke_arn
  payload_format_version = "2.0"
}
resource "aws_apigatewayv2_route" "api" {
  for_each  = local.routes
  api_id    = aws_apigatewayv2_api.http.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.api[each.key].id}"
}
resource "aws_lambda_permission" "gateway" {
  for_each      = local.routes
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.fn[each.key].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}
output "url" { value = aws_apigatewayv2_api.http.api_endpoint }
output "key" {
  value     = random_password.api.result
  sensitive = true
}
