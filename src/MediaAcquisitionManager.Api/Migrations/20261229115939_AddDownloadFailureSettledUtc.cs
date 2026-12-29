using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MediaAcquisitionManager.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDownloadFailureSettledUtc : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "FailureSettledUtc",
                table: "DownloadJobs",
                type: "TEXT",
                nullable: true);

            // A failed download now waits for its sender until they file it away; those that had failed before were among
            // the finished jobs, and stay there. EF's own UpdateData by the status column, not a statement written by hand
            // (R22), so the time is a constant: this migration's day.
            migrationBuilder.UpdateData(
                table: "DownloadJobs",
                keyColumn: "Status",
                keyValue: "Failed",
                column: "FailureSettledUtc",
                value: new DateTime(2026, 12, 29, 0, 0, 0, DateTimeKind.Utc));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "FailureSettledUtc",
                table: "DownloadJobs");
        }
    }
}
