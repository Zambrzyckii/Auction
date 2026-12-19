using System.Text;
using FluentValidation;

namespace AuctionServer.Modules.Identity.Application.Commands.RegisterBot;

public sealed class RegisterBotCommandValidator : AbstractValidator<RegisterBotCommand>
{
    public RegisterBotCommandValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(64);
        // Password: 8-64 chars, at most 72 UTF-8 bytes (BCrypt ignores the rest), lowercase, uppercase, digit and special character
        RuleFor(x => x.Password)
            .Cascade(CascadeMode.Stop)
            .NotEmpty()
            .MinimumLength(8)
            .MaximumLength(64)
            .Must(password => Encoding.UTF8.GetByteCount(password) <= 72).WithMessage("Password is too long")
            .Matches(@"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\da-zA-Z]).{8,}$");
        RuleFor(x => x.Username).NotEmpty().MaximumLength(30);
        RuleFor(x => x.Name).NotEmpty().MaximumLength(30);
        RuleFor(x => x.Surname).NotEmpty().MaximumLength(30);
        RuleFor(x => x.Birthday).LessThan(_ => DateOnly.FromDateTime(DateTime.UtcNow));
    }
}