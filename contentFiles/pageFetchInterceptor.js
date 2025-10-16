(function () {
  console.log("✅ Fetch interceptor injected in page context");

  // Backup original fetch
  const originalFetch = window.fetch;

  window.fetch = async (...args) => {
    const response = await originalFetch(...args);

    try {
      const url = new URL(args[0]);
      if (url.hostname.includes("linkedin.com")) {

        // Debug log to verify which URLs are captured
        console.log("🎯 LinkedIn Fetch:", url.href);

        if (url.pathname.includes("voyagerMessagingGraphQL/graphql")) {
          const queryId = url.searchParams.get("queryId");
          console.log("queryId: ",queryId)
          
          if (queryId) {
            console.log("💥 Captured GraphQL QueryId:", queryId);

            if (queryId.includes("messengerConversations")) {
              window.postMessage({
                type: "LINKEDIN_QUERY_CAPTURED",
                key: "messengerConversationsQueryId",
                value: queryId
              });
            }

            if (queryId.includes("messengerMessages")) {
              window.postMessage({
                type: "LINKEDIN_QUERY_CAPTURED",
                key: "messengerMessagesQueryId",
                value: queryId
              });
            }
          }
        }
      }
    } catch (err) {
      console.error("❌ Error in fetch interception:", err);
    }

    return response;
  };
})();
