module "iot" {
  source     = "../lab3/terraform"
  subnets    = aws_subnet.private[*].id
  app_sg     = aws_security_group.sg["app"].id
  database   = merge(local.pg, { PGPASSWORD = random_password.db.result, NODE_EXTRA_CA_CERTS = "/var/runtime/ca-cert.pem" })
  depends_on = [aws_budgets_budget.lab]
}
output "iot_url" { value = module.iot.url }
output "api_key" {
  value     = module.iot.key
  sensitive = true
}
