chrome.runtime.onMessage.addListener(async (msg, sender, sendResponse) => {
  if (msg.action == "getQueryId") {

    (async () => {
      console.log("📌 LinkedIn QueryId capture script started");

      // Wait for LinkedIn tab to load and requests to fire
      await new Promise(r => setTimeout(r, 10000)); // 5 seconds wait

      // Function to get dynamic queryId from performance entries
      async function getDynamicQueryId(apiName) {
        const performanceEntries = performance.getEntriesByType("resource");

        console.log("performanceEntries: ", performanceEntries)
        // Filter LinkedIn GraphQL requests
        const linkedInRequests = performanceEntries.filter(entry =>
          entry.name.includes("voyager/api/voyagerMessagingGraphQL/graphql")
        );

        console.log("linkedInRequests: ", linkedInRequests)

        // for (const req of linkedInRequests) {
        try {
          const url = new URL(linkedInRequests[linkedInRequests.length - 1].name);
          const query = url.search;
          if (url.search.includes(apiName)) {
            let queryId = query.split('Id=')[1].split('&')[0]
            return queryId; // Return first matching queryId
          }
        } catch (e) {
          console.error("Error parsing URL:", req.name, e);
        }
        // }

        throw new Error(`QueryId for ${apiName} not found`);
      }

      try {
        // Capture messengerConversations queryId
        const conversationsQueryId = await getDynamicQueryId("messengerConversations");
        console.log("💬 Captured messengerConversations QueryId:", conversationsQueryId);

        // Save both queryIds to chrome.storage.local   messengerMessagesQueryId: messagesQueryId
        chrome.storage.local.get(['usersQueryId', 'userData'], function (res) {
          console.log("user all data: ", res)
          if (res?.usersQueryId && res?.usersQueryId.length > 0) {
            let queryId = res?.usersQueryId
            let newQueryId = {
              publicId: res.userData.data.publicId,
              conversationsQueryId: conversationsQueryId
            }
            queryId.push(newQueryId)
            chrome.storage.local.set({ usersQueryId: queryId }, () => {
              console.log("✅ QueryIds saved in chrome.storage.local");
              chrome.runtime.sendMessage({ action: "startFetchingMessegs" });
            });
          } else {
            let newQueryId = {
              publicId: res.userData.data.publicId,
              conversationsQueryId: conversationsQueryId
            }

            chrome.storage.local.set({ usersQueryId: [newQueryId] }, () => {
              console.log("✅ QueryIds saved in chrome.storage.local 2");
              chrome.runtime.sendMessage({ action: "startFetchingMessegs" });
            });
          }

        })


      } catch (err) {
        console.error("❌ Error capturing QueryIds:", err);
      }
    })();



  }

  if (msg.action == "newJSESSIONID") {
    console.log("newJSESSIONID: ", msg.value)
    const js = msg.value;
    if (!js) {
      setStatus("JSESSIONID not found. Please login to LinkedIn in this browser and try again.");
      verifyBtn.disabled = false;
      return;
    }
    const csrf = js.replace(/"/g, '').replace(/"/g, '');
    console.log("csrf after filter: ", csrf)
    chrome.storage.local.set({ csrfToken: csrf }, () => {
      console.log("✅ csrf saved in chrome.storage.local", csrf)
      setStatus("Found JSESSIONID. Opening/using a LinkedIn tab...");

      chrome.runtime.sendMessage({ action: "findOrCreateLinkedInTab" }, (tabRes) => {
        console.log("tabRes: ", tabRes)
        if (!tabRes || !tabRes.ok) {
          setStatus("Unable to open LinkedIn tab.");
          return;
        }
        setStatus(`Using tab ${tabRes.tabId}. Verifying session...`);

        // chrome.runtime.sendMessage({ action: "executeAcriptBg", csrfToken: csrf})
      });
    })

    // const tab = await findOrCreateLinkedInTab();
    // setStatus(`Using tab ${tab.id}. Verifying session...`);

  }

  if (msg.action == "profileVerified") {
    const r = msg.payload;
    console.log("profileVerified:", r);
    chrome.storage.local.set({ userData: r }, function () {
      showUserData()
    })
  }

  if (msg.action == "profileVerifyFailed") {
    console.log("profileVerifyFailed")
    const r = msg.payload || {};
    setStatus(`Verification failed: HTTP ${r.status || ""} ${r.statusText || ""}. ${r.snippet || r.error || ""}`);
    preview(r?.snippet || r?.error || "");
  }

  if (msg.action == "linkedInTabFound") {
    console.log("linkedInTabFound")
    chrome.storage.local.get(['csrfToken'], function (res) {
      console.log("csrfToken: ", res.csrfToken)
      const csrf = res.csrfToken;
      chrome.runtime.sendMessage({ action: "executeAcriptBg", csrfToken: csrf, tabId: msg.tabId })
    })
    // chrome.runtime.sendMessage({ action: "executeAcriptBg", csrfToken: csrf, tabId: tabRes.tabId })
  }
});

let statusEl;
$(() => {
  statusEl = $('#status');
  $(document).on('click', '#verifyBtn', async function () {
    // verifyBtn.disabled = true;
    $(this).attr("disabled", true)
    $(this).text("Verifying...")
    $(this).css("opacity", "0.6")
    // setStatus("Checking cookies...");
    // profileArea.style.display = 'none';
    // preview("...");

    try {
      chrome.runtime.sendMessage({ action: "getJSESSIONID" }, async function (res1) {
        console.log("JSESSIONID response: ", res1)
        // const js = res1;
        // if (!js) {
        //   setStatus("JSESSIONID not found. Please login to LinkedIn in this browser and try again.");
        //   verifyBtn.disabled = false;
        //   return;
        // }
        // const csrf = buildCsrf(js.value);
        // setStatus("Found JSESSIONID. Opening/using a LinkedIn tab...");

        // chrome.runtime.sendMessage({ action: "findOrCreateLinkedInTab" }, (tabRes) => {
        //   if (!tabRes || !tabRes.ok) {
        //     setStatus("Unable to open LinkedIn tab.");
        //     return;
        //   }
        //   setStatus(`Using tab ${tabRes.tabId}. Verifying session...`);
        //   chrome.runtime.sendMessage({ action: "executeAcriptBg", csrfToken: csrf, tabId: tabRes.tabId })
        // });

        // success -> show profile
        // const p = r.data;
        // lastVerifiedProfile = { id: p.publicId || p.profileUrn || "me", name: (p.firstName||"") + " " + (p.lastName||""), imageUrl: p.imageUrl || null, profileUrn: p.profileUrn || null, raw: r.raw };
        // profileNameEl.textContent = lastVerifiedProfile.name;
        // profileIdEl.textContent = `Public ID: ${p.publicId || "N/A"}`;
        // if (lastVerifiedProfile.imageUrl) {
        //   profileImg.src = lastVerifiedProfile.imageUrl;
        //   profileImg.style.display = 'block';
        // } else {
        //   profileImg.style.display = 'none';
        //   profileImg.src = "";
        // }
        // profileArea.style.display = 'block';
        // postButtons.style.display = 'none';
        // setStatus("Verified. Review your profile details, then click Continue to fetch chats and save.");
        // preview(r.raw);
      })
    } catch (e) {
      setStatus("Error during verification: " + String(e));
      console.error(e);
    } finally {
      verifyBtn.disabled = false;
    }
  });
})

function buildCsrf(raw) {
  if (!raw) return null;
  let v = raw.replace(/^"|"$/g, "");
  if (v.startsWith("ajax:")) return v;
  return "ajax:" + v;
}

function setStatus(txt) { statusEl.textContent = txt; }

// findOrCreateLinkedInTab moved to background; content script requests it via message