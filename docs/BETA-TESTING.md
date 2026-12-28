# Bird Chaser beta testing

Apple manages build availability in TestFlight. The GitHub Release's
unsigned IPA remains the Sideloadly fallback. Its tester guide contains
the exact version, SHA-256 checksum, build ID and build date. Bird Chaser
does not impose a separate time limit on either channel.

Install Sideloadly only from <https://sideloadly.io/> and follow its current
official FAQ. Testers sign with their own Apple account; they must never send
their Apple password to the project owner. A free Apple account's usual
seven-day signing window still applies. TestFlight does not manage sideloads.

Beta builds expose **Settings > Beta testing > Create diagnostic package**.
The tester reviews the included/redacted inventory before sharing. Nothing is
uploaded automatically. A screenshot is captured only when the tester checks
**Include current screenshot** and then taps **Share diagnostic package**.
Cancelling the iOS share sheet sends nothing and is reported as cancelled.

Older packages with a built-in deadline require an update; changing the
current build does not modify a previously installed copy.
