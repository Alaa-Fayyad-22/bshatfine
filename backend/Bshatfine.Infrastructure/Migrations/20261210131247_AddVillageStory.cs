using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bshatfine.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddVillageStory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "AltitudeMeters",
                table: "DiscoverPage",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "DistanceFromBeirutKm",
                table: "DiscoverPage",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Residents",
                table: "DiscoverPage",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StoryQuoteAr",
                table: "DiscoverPage",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StoryQuoteEn",
                table: "DiscoverPage",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StoryTextAr",
                table: "DiscoverPage",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StoryTextEn",
                table: "DiscoverPage",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AltitudeMeters",
                table: "DiscoverPage");

            migrationBuilder.DropColumn(
                name: "DistanceFromBeirutKm",
                table: "DiscoverPage");

            migrationBuilder.DropColumn(
                name: "Residents",
                table: "DiscoverPage");

            migrationBuilder.DropColumn(
                name: "StoryQuoteAr",
                table: "DiscoverPage");

            migrationBuilder.DropColumn(
                name: "StoryQuoteEn",
                table: "DiscoverPage");

            migrationBuilder.DropColumn(
                name: "StoryTextAr",
                table: "DiscoverPage");

            migrationBuilder.DropColumn(
                name: "StoryTextEn",
                table: "DiscoverPage");
        }
    }
}
