using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<User> Users => Set<User>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Transaction> Transactions => Set<Transaction>();
    public DbSet<Person> Persons => Set<Person>();
    public DbSet<Debt> Debts => Set<Debt>();
    public DbSet<DebtPayment> DebtPayments => Set<DebtPayment>();
    public DbSet<KhqrInvoice> KhqrInvoices => Set<KhqrInvoice>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        // ----- User -----
        b.Entity<User>(e =>
        {
            e.HasIndex(x => x.TelegramUserId).IsUnique().HasFilter("[TelegramUserId] IS NOT NULL");
            e.Property(x => x.DisplayName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Username).HasMaxLength(100);
            e.Property(x => x.LanguageCode).HasMaxLength(10);
            e.Property(x => x.BakongAccountId).HasMaxLength(100);
        });

        // ----- Category -----
        b.Entity<Category>(e =>
        {
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.NameKh).HasMaxLength(100).IsRequired();
            e.Property(x => x.NameEn).HasMaxLength(100).IsRequired();
            e.Property(x => x.Icon).HasMaxLength(50);
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany(u => u.Categories)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ----- Transaction -----
        b.Entity<Transaction>(e =>
        {
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.RateSnapshot).HasColumnType("decimal(18,6)");
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.CategoryId);
            e.HasIndex(x => new { x.UserId, x.OccurredAt });
            e.HasOne(x => x.User).WithMany(u => u.Transactions)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // NoAction (not SetNull) to avoid multiple cascade paths to Users.
            e.HasOne(x => x.Category).WithMany(c => c.Transactions)
                .HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.NoAction);
        });

        // ----- Person -----
        b.Entity<Person>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.BakongAccountId).HasMaxLength(100);
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany(u => u.Persons)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ----- Debt -----
        b.Entity<Debt>(e =>
        {
            e.Property(x => x.Direction).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.PersonId);
            e.HasOne(x => x.User).WithMany(u => u.Debts)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Person).WithMany(p => p.Debts)
                .HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Restrict);
        });

        // ----- DebtPayment -----
        b.Entity<DebtPayment>(e =>
        {
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.KhqrMd5).HasMaxLength(64);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.DebtId);
            e.HasOne(x => x.Debt).WithMany(d => d.Payments)
                .HasForeignKey(x => x.DebtId).OnDelete(DeleteBehavior.Cascade);
        });

        // ----- KhqrInvoice -----
        b.Entity<KhqrInvoice>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.Md5).HasMaxLength(64).IsRequired();
            e.Property(x => x.QrString).IsRequired();
            e.HasIndex(x => x.Md5).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.DebtId);
            e.HasOne(x => x.User).WithMany()
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // NoAction (not SetNull) to avoid multiple cascade paths to Users.
            e.HasOne(x => x.Debt).WithMany()
                .HasForeignKey(x => x.DebtId).OnDelete(DeleteBehavior.NoAction);
        });
    }
}
