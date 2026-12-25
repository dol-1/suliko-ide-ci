# Private Web access

**There is nothing to set up here today, and no public online version of BB is offered.** Stock BB is a powerful local application; never bind its unauthenticated API to a public interface.

The proposed future flow uses an **owner-controlled** BB instance with a private Tailscale identity and **Tailscale Serve**, conditioned on independent access-control and security checks. A published website is only documentation; it does not turn on Tailscale or authorize private device access.

Do not use Tailscale Funnel, public port forwarding, or shared in-process tenancy as substitutes for the security gate. It has **not** been verified that Web does everything the Desktop app does.

See [privacy](privacy.en.md), [troubleshooting](troubleshooting.en.md) and [installation status](install.en.md).
