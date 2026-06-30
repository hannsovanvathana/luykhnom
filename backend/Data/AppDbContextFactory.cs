using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;

namespace LuyKnhom.Api.Data;

/// <summary>
/// Design-time factory used by <c>dotnet ef</c> (migrations / database update). It builds
/// <see cref="AppDbContext"/> directly from configuration instead of spinning up the full
/// web host — whose Swagger assembly can be blocked by Windows App Control on this machine,
/// which otherwise breaks the EF tooling. Not used at runtime.
/// </summary>
public class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var config = new ConfigurationBuilder()
            .SetBasePath(Directory.GetCurrentDirectory())
            .AddJsonFile("appsettings.json", optional: true)
            .AddJsonFile("appsettings.Development.json", optional: true)
            .AddEnvironmentVariables()
            .Build();

        var conn = config.GetConnectionString("Default")
                   ?? "Server=localhost;Database=LuyKnhom;Trusted_Connection=True;TrustServerCertificate=True";

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlServer(conn)
            .Options;

        return new AppDbContext(options);
    }
}
