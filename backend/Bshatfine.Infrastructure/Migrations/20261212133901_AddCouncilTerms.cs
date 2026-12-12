using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bshatfine.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddCouncilTerms : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CouncilTerms",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    StartYear = table.Column<int>(type: "integer", nullable: false),
                    EndYear = table.Column<int>(type: "integer", nullable: true),
                    IsCommittee = table.Column<bool>(type: "boolean", nullable: false),
                    PresidentAr = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    PresidentEn = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: true),
                    NoteAr = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    NoteEn = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    IsPublished = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CouncilTerms", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "CouncilTermAchievements",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CouncilTermId = table.Column<Guid>(type: "uuid", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    TextAr = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    TextEn = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CouncilTermAchievements", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CouncilTermAchievements_CouncilTerms_CouncilTermId",
                        column: x => x.CouncilTermId,
                        principalTable: "CouncilTerms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CouncilTermMembers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CouncilTermId = table.Column<Guid>(type: "uuid", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    NameAr = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    NameEn = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: true),
                    RoleAr = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    RoleEn = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CouncilTermMembers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CouncilTermMembers_CouncilTerms_CouncilTermId",
                        column: x => x.CouncilTermId,
                        principalTable: "CouncilTerms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CouncilTermAchievements_CouncilTermId_Position",
                table: "CouncilTermAchievements",
                columns: new[] { "CouncilTermId", "Position" });

            migrationBuilder.CreateIndex(
                name: "IX_CouncilTermMembers_CouncilTermId_Position",
                table: "CouncilTermMembers",
                columns: new[] { "CouncilTermId", "Position" });

            migrationBuilder.CreateIndex(
                name: "IX_CouncilTerms_IsPublished_StartYear",
                table: "CouncilTerms",
                columns: new[] { "IsPublished", "StartYear" });

            migrationBuilder.CreateIndex(
                name: "IX_CouncilTerms_OneOpenCouncil",
                table: "CouncilTerms",
                column: "IsCommittee",
                unique: true,
                filter: "\"EndYear\" IS NULL AND \"IsCommittee\" = false");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CouncilTermAchievements");

            migrationBuilder.DropTable(
                name: "CouncilTermMembers");

            migrationBuilder.DropTable(
                name: "CouncilTerms");
        }
    }
}
