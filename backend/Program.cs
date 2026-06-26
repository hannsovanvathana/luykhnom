using System.Text;
using System.Text.Json.Serialization;
using Hangfire;
using Hangfire.SqlServer;
using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Services.Bot;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// ---- Services ----
// Serialize/accept enums as their string names (Income/Expense, Receivable/…)
// to match the Angular client, which uses string unions for all enums.
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// EF Core (SQL Server) — "Default" connection string
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Default")));

// ---- Auth ----
builder.Services.Configure<TelegramOptions>(
    builder.Configuration.GetSection(TelegramOptions.SectionName));
builder.Services.Configure<JwtOptions>(
    builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.AddScoped<TelegramInitDataValidator>();
builder.Services.AddScoped<IJwtIssuer, JwtIssuer>();

// ---- Application services ----
builder.Services.AddScoped<LuyKnhom.Api.Services.ITransactionService, LuyKnhom.Api.Services.TransactionService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IPersonService, LuyKnhom.Api.Services.PersonService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IDebtService, LuyKnhom.Api.Services.DebtService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IKhqrService, LuyKnhom.Api.Services.KhqrService>();

// ---- Telegram bot + reminders ----
builder.Services.AddSingleton<ITelegramSender, TelegramSender>();
builder.Services.AddHostedService<TelegramBotHostedService>();
builder.Services.AddScoped<DebtReminderJob>();

// Hangfire (job store in SQL Server)
var hangfireConn = builder.Configuration.GetConnectionString("Default");
builder.Services.AddHangfire(cfg => cfg
    .SetDataCompatibilityLevel(CompatibilityLevel.Version_180)
    .UseSimpleAssemblyNameTypeSerializer()
    .UseRecommendedSerializerSettings()
    .UseSqlServerStorage(hangfireConn, new SqlServerStorageOptions
    {
        PrepareSchemaIfNecessary = true,
        QueuePollInterval = TimeSpan.FromSeconds(15)
    }));
builder.Services.AddHangfireServer();

var jwt = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwt.Issuer,
            ValidAudience = jwt.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
            ClockSkew = TimeSpan.FromMinutes(1)
        };
    });
builder.Services.AddAuthorization();

// Swagger / OpenAPI
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// CORS for the Angular SPA (dev) + Telegram web origins
// const string SpaCorsPolicy = "spa";
// builder.Services.AddCors(options =>
// {
//     options.AddPolicy(SpaCorsPolicy, policy =>
//     {
//         policy.WithOrigins(
//                 "http://localhost:4200",   // Angular dev server
//                 "https://web.telegram.org",
//                 "https://telegram.org")
//             .AllowAnyHeader()
//             .AllowAnyMethod();
//     });
// });

const string SpaCorsPolicy = "spa";

builder.Services.AddCors(options =>
{
    options.AddPolicy(SpaCorsPolicy, policy =>
    {
        policy.SetIsOriginAllowed(_ => true)
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

var app = builder.Build();

// ---- HTTP pipeline ----
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// NOTE: UseHttpsRedirection ត្រូវ disable នៅ dev —
// Cloudflare Tunnel terminate HTTPS រួចហើយ, ហើយ redirect នេះ
// បំផ្លាញ CORS preflight។ បើ prod ប្រើ reverse proxy ត្រឹមត្រូវវិញ។
if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}

app.UseRouting();

app.UseCors(SpaCorsPolicy);   // ហៅតែ ១ ដង, ក្រោយ Routing, មុន Authentication

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Hangfire dashboard (dev only) + recurring debt reminder (daily 08:00).
if (app.Environment.IsDevelopment())
{
    app.UseHangfireDashboard("/hangfire");
}
RecurringJob.AddOrUpdate<DebtReminderJob>(
    "debt-reminders", job => job.RunAsync(), "0 8 * * *");

app.Run();