export function createSmtp(config, createTransport = async options => {
  const {default:nodemailer} = await import('nodemailer');
  return nodemailer.createTransport(options);
}) {
  return {
    async send(message) {
      const transport = await createTransport({
        host:config.host, port:config.port,
        secure:config.mode === 'implicit', requireTLS:config.mode === 'starttls',
        tls:{rejectUnauthorized:true}, auth:{user:config.user, pass:config.password},
        disableFileAccess:true, disableUrlAccess:true, logger:false, debug:false,
        connectionTimeout:8000, greetingTimeout:8000, socketTimeout:12000
      });
      try {
        const info = await transport.sendMail({
          from:config.from, to:message.recipient,
          envelope:{from:config.from,to:[message.recipient]},
          messageId:message.messageId, subject:message.subject, text:message.text, html:message.html
        });
        return info.accepted.length === 1 ? 'accepted' : 'unknown';
      } catch (error) {
        if (error.responseCode >= 400 && error.responseCode < 500) return 'retryable';
        if (error.responseCode >= 500 && error.responseCode < 600) return 'permanent_failure';
        return 'unknown';
      } finally { transport.close(); }
    }
  };
}
