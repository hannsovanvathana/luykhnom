using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LuyKnhom.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDebtPaymentKhqrMd5Unique : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_DebtPayments_KhqrMd5",
                table: "DebtPayments",
                column: "KhqrMd5",
                unique: true,
                filter: "[KhqrMd5] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_DebtPayments_KhqrMd5",
                table: "DebtPayments");
        }
    }
}
