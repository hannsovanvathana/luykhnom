using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LuyKnhom.Api.Entities;

[Table("subscriptions")]
public class Subscription
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    [Column("id")]
    public long Id { get; set; }

    [Column("user_id")]
    public long UserId { get; set; }

    public User User { get; set; } = null!;

    [Column("name")]
    [MaxLength(100)]
    public string Name { get; set; } = "";

    [Column("amount_minor")]
    public long AmountMinor { get; set; }

    [Column("currency")]
    [MaxLength(10)]
    public string Currency { get; set; } = "USD";

    [Column("cycle_days")]
    public int CycleDays { get; set; } = 30;

    [Column("next_billing_date")]
    public DateTime NextBillingDate { get; set; }
}
