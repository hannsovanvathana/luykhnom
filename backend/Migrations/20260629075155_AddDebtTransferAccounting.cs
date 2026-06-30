using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LuyKnhom.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDebtTransferAccounting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsTransfer",
                table: "Transactions",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<long>(
                name: "PrincipalTransactionId",
                table: "Debts",
                type: "bigint",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsTransfer",
                table: "Transactions");

            migrationBuilder.DropColumn(
                name: "PrincipalTransactionId",
                table: "Debts");
        }
    }
}
