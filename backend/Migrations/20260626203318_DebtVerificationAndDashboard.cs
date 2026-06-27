using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LuyKnhom.Api.Migrations
{
    /// <inheritdoc />
    public partial class DebtVerificationAndDashboard : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ReceiptImage",
                table: "DebtPayments",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "VerificationStatus",
                table: "DebtPayments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "VerifiedAt",
                table: "DebtPayments",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ReceiptImage",
                table: "DebtPayments");

            migrationBuilder.DropColumn(
                name: "VerificationStatus",
                table: "DebtPayments");

            migrationBuilder.DropColumn(
                name: "VerifiedAt",
                table: "DebtPayments");
        }
    }
}
