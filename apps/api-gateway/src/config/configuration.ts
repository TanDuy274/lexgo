export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  userSvcUrl: process.env.USER_SVC_URL,
  contentSvcUrl: process.env.CONTENT_SVC_URL,
  practiceSvcUrl: process.env.PRACTICE_SVC_URL,
  analyticsSvcUrl: process.env.ANALYTICS_SVC_URL,
  aiSvcUrl: process.env.AI_SVC_URL,
});
