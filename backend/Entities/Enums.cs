namespace LuyKnhom.Api.Entities;

/// <summary>Transaction / category direction.</summary>
public enum TransactionType
{
    Income,
    Expense
}

/// <summary>Debt direction relative to the owning user.</summary>
public enum DebtDirection
{
    /// <summary>Someone owes the user (គេជំពាក់ខ្ញុំ).</summary>
    Receivable,
    /// <summary>The user owes someone (ខ្ញុំជំពាក់គេ).</summary>
    Payable
}

/// <summary>Lifecycle of a debt based on payments recorded.</summary>
public enum DebtStatus
{
    Pending,
    Partial,
    Paid,
    Overdue,
    Cancelled
}

public enum PaymentVerificationStatus
{
    Pending,
    Approved,
    Rejected
}

/// <summary>Lifecycle of a generated KHQR invoice.</summary>
public enum KhqrStatus
{
    Pending,
    Paid,
    Expired
}
