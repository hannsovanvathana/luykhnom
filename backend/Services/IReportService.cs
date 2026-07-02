using LuyKnhom.Api.Dtos;

namespace LuyKnhom.Api.Services;

public interface IReportService
{
    Task<BalanceSheetDto> GetBalanceSheetAsync(long userId, string currency);
    Task<ProfitAndLossDto> GetProfitAndLossAsync(long userId, string currency, DateTime start, DateTime end);
    Task<TodaySummaryDto> GetTodaySummaryAsync(long userId);
}
