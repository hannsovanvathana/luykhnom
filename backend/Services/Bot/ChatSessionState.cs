namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Lightweight per-chat conversation state for the Telegram bot.
/// Keeps track of what the bot is currently waiting for so multi-step flows
/// (receipt splitting, partial debt payment, category change) can edit the
/// same message instead of spawning new ones.
///
/// Stored in-memory only — restart loses in-flight flows (acceptable for MVP).
/// </summary>
public enum ChatSessionState
{
    /// <summary>Normal idle state — quick-add parser handles free text.</summary>
    Idle = 0,

    /// <summary>Waiting for the user to type a partial payment amount after tapping "សងមួយផ្នែក".</summary>
    AwaitingPartialAmount,

    /// <summary>Active receipt-splitting session — user is assigning items to people.</summary>
    SplittingReceipt,

    /// <summary>Waiting for the user to pick a new category for a just-created transaction.</summary>
    AwaitingCategory
}

/// <summary>
/// Per-chat session payload. The generic Payload holds flow-specific data
/// (e.g. the ReceiptSplitSession Id, the transaction Id being re-categorized, etc.).
/// </summary>
public record ChatSession(ChatSessionState State, string? Payload = null);