using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bshatfine.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddNewsPhotos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "NewsPhotos",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    NewsId = table.Column<Guid>(type: "uuid", nullable: false),
                    StorageKey = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_NewsPhotos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_NewsPhotos_News_NewsId",
                        column: x => x.NewsId,
                        principalTable: "News",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_NewsPhotos_NewsId_Position",
                table: "NewsPhotos",
                columns: new[] { "NewsId", "Position" });

            // Every existing cover becomes photo #1 of its article
            migrationBuilder.Sql("""
                INSERT INTO "NewsPhotos" ("Id", "NewsId", "StorageKey", "Position", "CreatedAt")
                SELECT gen_random_uuid(), n."Id", n."CoverImagePath", 0, now()
                FROM "News" n
                WHERE n."CoverImagePath" IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM "NewsPhotos" p WHERE p."NewsId" = n."Id");
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "NewsPhotos");
        }
    }
}