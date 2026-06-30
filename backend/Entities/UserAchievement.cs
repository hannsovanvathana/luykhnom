using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace LuyKnhom.Api.Entities;

[Table("user_achievements")]
public class UserAchievement
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    [Column("id")]
    public long Id { get; set; }

    [Column("user_id")]
    public long UserId { get; set; }

    public User User { get; set; } = null!;

    [Column("badge_type")]
    [MaxLength(50)]
    public string BadgeType { get; set; } = "";

    [Column("unlocked_at")]
    public DateTime UnlockedAt { get; set; } = DateTime.UtcNow;
}
