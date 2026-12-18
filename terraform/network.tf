data "aws_availability_zones" "available" { state = "available" }
data "aws_caller_identity" "me" {}
resource "aws_budgets_budget" "lab" {
  name         = "study-shelf-monthly"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  cost_types {
    include_credit = false
    include_refund = false
  }
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 20
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.email]
  }
  lifecycle {
    precondition {
      condition     = !endswith(data.aws_caller_identity.me.arn, ":root")
      error_message = "Use a separate IAM identity, never root."
    }
  }
}
resource "aws_vpc" "lab" {
  cidr_block           = "10.41.0.0/16"
  enable_dns_hostnames = true
  depends_on           = [aws_budgets_budget.lab]
}
resource "aws_subnet" "public" {
  count             = 2
  vpc_id            = aws_vpc.lab.id
  cidr_block        = cidrsubnet(aws_vpc.lab.cidr_block, 8, count.index)
  availability_zone = data.aws_availability_zones.available.names[count.index]
}
resource "aws_subnet" "private" {
  count             = 2
  vpc_id            = aws_vpc.lab.id
  cidr_block        = cidrsubnet(aws_vpc.lab.cidr_block, 8, count.index + 10)
  availability_zone = data.aws_availability_zones.available.names[count.index]
}
resource "aws_internet_gateway" "igw" { vpc_id = aws_vpc.lab.id }
resource "aws_route_table" "web" {
  vpc_id = aws_vpc.lab.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.igw.id
  }
}
resource "aws_route_table_association" "web" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.web.id
}
resource "aws_security_group" "sg" {
  for_each = toset(["alb", "app", "db"])
  name     = "shelf-${each.key}"
  vpc_id   = aws_vpc.lab.id
}
resource "aws_vpc_security_group_ingress_rule" "web" {
  security_group_id = aws_security_group.sg["alb"].id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
}
locals {
  hops = { api = { src = "alb", dst = "app", port = 8080 }, postgres = { src = "app", dst = "db", port = 5432 } }
}
resource "aws_vpc_security_group_ingress_rule" "hop" {
  for_each                     = local.hops
  security_group_id            = aws_security_group.sg[each.value.dst].id
  referenced_security_group_id = aws_security_group.sg[each.value.src].id
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}
resource "aws_vpc_security_group_egress_rule" "hop" {
  for_each                     = local.hops
  security_group_id            = aws_security_group.sg[each.value.src].id
  referenced_security_group_id = aws_security_group.sg[each.value.dst].id
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}
resource "aws_vpc_security_group_egress_rule" "aws" {
  security_group_id = aws_security_group.sg["app"].id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}
resource "aws_db_subnet_group" "db" { subnet_ids = aws_subnet.private[*].id }
resource "random_password" "db" {
  length  = 32
  special = false
}
resource "aws_db_instance" "db" {
  identifier               = "shelf-postgres"
  engine                   = "postgres"
  engine_version           = "16"
  instance_class           = "db.t4g.micro"
  allocated_storage        = 20
  storage_type             = "gp3"
  storage_encrypted        = true
  db_name                  = "shelf"
  username                 = "shelfadmin"
  password                 = random_password.db.result
  publicly_accessible      = false
  multi_az                 = false
  backup_retention_period  = 0
  skip_final_snapshot      = true
  delete_automated_backups = true
  db_subnet_group_name     = aws_db_subnet_group.db.name
  vpc_security_group_ids   = [aws_security_group.sg["db"].id]
}
locals {
  pg = { PGHOST = aws_db_instance.db.address, PGDATABASE = aws_db_instance.db.db_name, PGUSER = aws_db_instance.db.username, PGSSLMODE = "verify-full" }
}
