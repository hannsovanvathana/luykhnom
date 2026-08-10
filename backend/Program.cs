using System.Net;
using System.Text;
using System.Text.Json.Serialization;
using Hangfire;
using Hangfire.SqlServer;
using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Services.Bot;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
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
// Loads fonts + logo once, then draws the branded KHQR card for bot sends.
builder.Services.AddSingleton<LuyKnhom.Api.Services.IKhqrCardRenderer, LuyKnhom.Api.Services.KhqrCardRenderer>();
// Enhances a product photo to a white-background studio image via OpenAI image edit.
builder.Services.AddSingleton<LuyKnhom.Api.Services.IProductImageEnhancer, LuyKnhom.Api.Services.ProductImageEnhancer>();
builder.Services.AddScoped<LuyKnhom.Api.Services.ITransactionService, LuyKnhom.Api.Services.TransactionService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IUserPreferenceService, LuyKnhom.Api.Services.UserPreferenceService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.ICategoryMemoryService, LuyKnhom.Api.Services.CategoryMemoryService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.ITransactionImageService, LuyKnhom.Api.Services.TransactionImageService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IProductService, LuyKnhom.Api.Services.ProductService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IPersonService, LuyKnhom.Api.Services.PersonService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IDebtService, LuyKnhom.Api.Services.DebtService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IGoalService, LuyKnhom.Api.Services.GoalService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.ITontineService, LuyKnhom.Api.Services.TontineService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IGiftService, LuyKnhom.Api.Services.GiftService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IWalletService, LuyKnhom.Api.Services.WalletService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IKhqrService, LuyKnhom.Api.Services.KhqrService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.INotificationService, LuyKnhom.Api.Services.NotificationService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IReportService, LuyKnhom.Api.Services.ReportService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IFinanceStatsService, LuyKnhom.Api.Services.FinanceStatsService>();

// ---- AI text providers (OpenAI + Gemini) with automatic fallback ----
// AI:Provider picks the PRIMARY text LLM ("OpenAI" default | "Gemini"); the other is used as
// an automatic fallback when the primary is down / rate-limited / times out. Providers with
// no API key are skipped. Both are singletons because OpenAiService (which consumes them) is
// a singleton. Per-attempt timeout is AI:TimeoutSeconds (default 20).
builder.Services.AddSingleton<LuyKnhom.Api.Services.Ai.OpenAiChatProvider>();
builder.Services.AddSingleton<LuyKnhom.Api.Services.Ai.GeminiChatProvider>(sp =>
    new LuyKnhom.Api.Services.Ai.GeminiChatProvider(
        sp.GetRequiredService<IConfiguration>(),
        new HttpClient { Timeout = TimeSpan.FromSeconds(60) },
        sp.GetRequiredService<ILogger<LuyKnhom.Api.Services.Ai.GeminiChatProvider>>()));
builder.Services.AddSingleton<LuyKnhom.Api.Services.Ai.IChatProvider>(sp =>
{
    var openai = sp.GetRequiredService<LuyKnhom.Api.Services.Ai.OpenAiChatProvider>();
    var gemini = sp.GetRequiredService<LuyKnhom.Api.Services.Ai.GeminiChatProvider>();
    var primaryIsGemini = string.Equals(builder.Configuration["AI:Provider"], "Gemini", StringComparison.OrdinalIgnoreCase);
    var ordered = primaryIsGemini
        ? new LuyKnhom.Api.Services.Ai.IChatProvider[] { gemini, openai }
        : new LuyKnhom.Api.Services.Ai.IChatProvider[] { openai, gemini };
    return new LuyKnhom.Api.Services.Ai.FallbackChatProvider(
        ordered, builder.Configuration,
        sp.GetRequiredService<ILogger<LuyKnhom.Api.Services.Ai.FallbackChatProvider>>());
});
builder.Services.AddSingleton<LuyKnhom.Api.Services.IAiService, LuyKnhom.Api.Services.OpenAiService>();

// ---- Bakong auto-confirm (KHQR payment polling) ----
builder.Services.Configure<LuyKnhom.Api.Services.BakongOptions>(
    builder.Configuration.GetSection(LuyKnhom.Api.Services.BakongOptions.SectionName));
builder.Services.AddHttpClient<LuyKnhom.Api.Services.IBakongPaymentService, LuyKnhom.Api.Services.BakongPaymentService>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IKhqrSettlementService, LuyKnhom.Api.Services.KhqrSettlementService>();

// ---- Telegram bot + reminders ----
builder.Services.AddSingleton<ITelegramSender, TelegramSender>();
builder.Services.AddSingleton<IDebtLinkToken, DebtLinkToken>();
builder.Services.AddHostedService<TelegramBotHostedService>();
builder.Services.AddScoped<DebtReminderJob>();
builder.Services.AddScoped<LuyKnhom.Api.Services.IDebtRequestService, LuyKnhom.Api.Services.DebtRequestService>();
builder.Services.AddScoped<WeeklyInsightJob>();
builder.Services.AddScoped<LuyKnhom.Api.Services.Bot.IDebtReminderService, LuyKnhom.Api.Services.Bot.DebtReminderService>();
builder.Services.AddScoped<KhqrPollingJob>();
builder.Services.AddScoped<LuyKnhom.Api.Services.Bot.DailyDigestService>();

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

// Trust the local reverse proxy (Nginx or cloudflared) so HTTPS terminated at
// the edge is preserved when the request reaches Kestrel over HTTP.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownProxies.Add(IPAddress.Loopback);
    options.KnownProxies.Add(IPAddress.IPv6Loopback);
    foreach (var configuredProxy in builder.Configuration.GetSection("ReverseProxy:KnownProxies").Get<string[]>() ?? [])
    {
        if (IPAddress.TryParse(configuredProxy, out var address))
            options.KnownProxies.Add(address);
    }
});

// Swagger / OpenAPI
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

const string SpaCorsPolicy = "spa";

builder.Services.AddCors(options =>
{
    options.AddPolicy(SpaCorsPolicy, policy =>
    {
        var configured = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        var allowed = configured
            .Append("http://localhost:4200")
            .Append("http://127.0.0.1:4200")
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
        policy.WithOrigins(allowed).AllowAnyHeader().AllowAnyMethod();
    });
});

var app = builder.Build();

app.UseForwardedHeaders();

// Apply any pending EF migrations on startup so a fresh pull / new column is
// reflected in the database without a manual `dotnet ef database update`.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    try
    {
        if (db.Database.GetPendingMigrations().Any())
            db.Database.Migrate();
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Startup database migration failed.");
        throw;
    }
}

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
{
    using var scope = app.Services.CreateScope();
    var recurringJobManager = scope.ServiceProvider.GetRequiredService<IRecurringJobManager>();
    TimeZoneInfo cambodiaTimeZone;
    try { cambodiaTimeZone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Phnom_Penh"); }
    catch (TimeZoneNotFoundException)
    {
        cambodiaTimeZone = TimeZoneInfo.FindSystemTimeZoneById("SE Asia Standard Time");
    }
    var localSchedule = new RecurringJobOptions { TimeZone = cambodiaTimeZone };

    recurringJobManager.AddOrUpdate<LuyKnhom.Api.Services.Bot.DebtReminderJob>(
        "debt-reminders", job => job.RunAsync(), "0 8 * * *", localSchedule);
    recurringJobManager.AddOrUpdate<LuyKnhom.Api.Services.Bot.DailyInsightsJob>(
        "daily-insights", job => job.RunAsync(), "0 9 * * *", localSchedule);
    recurringJobManager.AddOrUpdate<LuyKnhom.Api.Services.Bot.SubscriptionDetectorJob>(
        "subscription-alerts", job => job.RunAsync(), "0 10 * * *", localSchedule);
    recurringJobManager.AddOrUpdate<WeeklyInsightJob>(
        "weekly-insights", job => job.RunAsync(), "0 18 * * 0", localSchedule);

    recurringJobManager.AddOrUpdate<LuyKnhom.Api.Services.Bot.DailyDigestService>(
        "morning-digest", job => job.SendMorningSummariesAsync(), "0 8 * * *", localSchedule);
    recurringJobManager.AddOrUpdate<LuyKnhom.Api.Services.Bot.DailyDigestService>(
        "evening-checkin", job => job.SendEveningCheckInAsync(), "0 20 * * *", localSchedule);

    // Auto-confirm: poll open KHQR invoices against Bakong every minute
    recurringJobManager.AddOrUpdate<KhqrPollingJob>(
        "khqr-poll", job => job.RunAsync(), Cron.Minutely, new RecurringJobOptions());
}

app.Run();
