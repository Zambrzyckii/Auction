using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AuctionServer.Shared.Infrastructure.Delivery.Migrations
{
    /// <inheritdoc />
    public partial class Tune_Delivery_Autovacuum : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("ALTER TABLE \"DeliveryMessages\" SET (autovacuum_vacuum_scale_factor = 0.0, autovacuum_vacuum_threshold = 1000);");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("ALTER TABLE \"DeliveryMessages\" RESET (autovacuum_vacuum_scale_factor, autovacuum_vacuum_threshold);");
        }
    }
}
