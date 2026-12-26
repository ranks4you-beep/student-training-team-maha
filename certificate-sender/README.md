# Certificate Sender for Windows
This portable graphical application works with the existing Student Training Platform and signed-in **Classic Outlook** on Windows. It does not require PowerShell, a Microsoft Graph app registration, administrator rights, or a stored email password. It is an unsigned preview, not a trusted-publisher signed release. Windows or organisational policies may block it; do not bypass those policies.

1. Download CertificateSender.exe once from the verified GitHub release and keep it in a convenient folder.
2. On the platform, approve issued PDFs and select **Send via Outlook Classic**. Enter the exact unit SMTP address, review the recipients, and download the batch (.certbatch).
3. Open Certificate Sender and select the batch. The file is opened directly; no ZIP extraction is needed. The app can also read the previously downloaded ZIP, if the package has not expired. It ignores all executable or script entries.
4. Review the sender and recipients and click **Confirm and send**. Confirm the dialog. Each message is submitted individually to Classic Outlook.
5. Check Outlook Sent Items/Outbox and refresh the archive. "Submitted" means Outlook accepted the message, not that delivery was confirmed. If reporting failed, import the batch receipt from the same folder or use **Save receipt**.

Packages contain private participant data and a temporary, one-use sender authorization. Do not share them. Expiry is four hours. The platform must cancel only unclaimed packages before preparing a replacement. If delivery is uncertain, check Outlook before any resend. The application never retries submitted or ambiguous messages.

Windows CI compiles the .NET Framework WinForms executable and runs an offline package validation self-test. This does not test Outlook COM or deliver mail. A single live test to a controlled mailbox is required before using a real batch.
