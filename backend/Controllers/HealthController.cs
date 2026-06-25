using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class HealthController : ControllerBase
{
    // GET /api/health
    [HttpGet]
    public IActionResult Get() => Ok(new { status = "ok" });
}
