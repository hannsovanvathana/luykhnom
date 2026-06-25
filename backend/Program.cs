var builder = WebApplication.CreateBuilder(args);

// ---- Services ----
builder.Services.AddControllers();

// Swagger / OpenAPI
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// CORS for the Angular SPA (dev) + Telegram web origins
const string SpaCorsPolicy = "spa";
builder.Services.AddCors(options =>
{
    options.AddPolicy(SpaCorsPolicy, policy =>
    {
        policy.WithOrigins(
                "http://localhost:4200",   // Angular dev server
                "https://web.telegram.org",
                "https://telegram.org")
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

app.UseHttpsRedirection();

app.UseCors(SpaCorsPolicy);

app.UseAuthorization();

app.MapControllers();

app.Run();
