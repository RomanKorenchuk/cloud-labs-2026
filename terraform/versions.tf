terraform {
  required_version = ">= 1.7.0"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 6.0" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    archive = { source = "hashicorp/archive", version = "~> 2.6" }
  }
}
provider "aws" {
  region = var.region
  default_tags { tags = { Project = "StudyShelf" } }
}
variable "region" { default = "eu-north-1" }
variable "email" {
  type      = string
  sensitive = true
}
variable "repo" { default = "RomanKorenchuk@123197188/cloud-labs-2026@1502259288" }
