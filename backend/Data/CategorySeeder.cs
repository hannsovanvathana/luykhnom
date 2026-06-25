using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Data;

/// <summary>
/// Default Khmer income/expense categories inserted for every new user.
/// </summary>
public static class CategorySeeder
{
    public record CategoryDef(string NameKh, string NameEn, TransactionType Type, string Icon);

    public static readonly IReadOnlyList<CategoryDef> Defaults = new List<CategoryDef>
    {
        // Expense
        new("ម្ហូប",        "Food",          TransactionType.Expense, "🍚"),
        new("កាហ្វេ",       "Coffee",        TransactionType.Expense, "☕"),
        new("ដឹកជញ្ជូន",   "Transport",     TransactionType.Expense, "🛵"),
        new("ទិញឥវ៉ាន់",   "Shopping",      TransactionType.Expense, "🛍️"),
        new("ផ្ទះ/ឧបករណ៍", "Bills & Home",  TransactionType.Expense, "🏠"),
        new("សុខភាព",      "Health",        TransactionType.Expense, "💊"),
        new("កម្សាន្ត",     "Entertainment", TransactionType.Expense, "🎮"),
        new("ផ្សេងៗ",      "Other",         TransactionType.Expense, "📦"),
        // Income
        new("ប្រាក់ខែ",     "Salary",        TransactionType.Income,  "💼"),
        new("លក់ដូរ",      "Sales",         TransactionType.Income,  "🧾"),
        new("អំណោយ",      "Gift",          TransactionType.Income,  "🎁"),
        new("ផ្សេងៗ",      "Other",         TransactionType.Income,  "💰"),
    };

    /// <summary>Build a fresh set of default categories owned by the given user.</summary>
    public static IEnumerable<Category> ForUser(long userId) =>
        Defaults.Select(d => new Category
        {
            UserId = userId,
            NameKh = d.NameKh,
            NameEn = d.NameEn,
            Type = d.Type,
            Icon = d.Icon
        });
}
