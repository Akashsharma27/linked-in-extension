chrome.runtime.onMessage.addListener(async (msg, sender, sendResponse) => {
  if (msg.action === "getJSESSIONID") {
    chrome.cookies.get({ url: "https://www.linkedin.com", name: "JSESSIONID" }, cookie => {
      console.log("cookie is: ", cookie)
      if (cookie){
        chrome.tabs.sendMessage(sender.tab.id, { action: "newJSESSIONID", value: cookie.value });
        sendResponse({ ok: true, value: cookie.value });
      } 
      else{
        sendResponse({ ok: false, error: "JSESSIONID not found" });
      } 
    });
    return true; // async response
  }

  if (msg.action == "openLinkedinTab") {
    let linkedinLink = `https://www.linkedin.com/messaging/`
    chrome.tabs.create({ url: linkedinLink, active: true, pinned: false }, function (tabs) {
      console.log("created tab id: ", tabs)
      chrome.storage.local.set({ opendLinkedinTabId: tabs.id }, function () {
        chrome.tabs.onUpdated.addListener(linkedinTabListener);
      }
      );
    })
  }

  if (msg.action === "findOrCreateLinkedInTab") {
    (async () => {
      try {
        // const tabs = await chrome.tabs.query({ url: "*://*.linkedin.com/*" });
        // if (tabs && tabs.length) {
        //   console.log("tabs: ", tabs)
        //   for (const t of tabs) if (t.status === "complete") {
        //     chrome.tabs.sendMessage(t.id, { action: "linkedInTabFound", tabId: t.id });
        //     return sendResponse({ ok: true, tabId: t.id });
        //   }
        // }else{
          chrome.tabs.create({ url: "https://www.linkedin.com/messaging/", active: false }, (tab) => {
            if (chrome.runtime.lastError || !tab) return sendResponse({ ok: false, error: chrome.runtime.lastError?.message || "Tab create failed" });
            const createdTabId = tab.id;
            console.log("createdTabId: ", createdTabId)
            const onUpdated = (id, changeInfo, updatedTab) => {
              if (id === createdTabId && changeInfo.status === 'complete') {
                chrome.tabs.sendMessage(createdTabId, { action: "linkedInTabFound", tabId: createdTabId });
                chrome.tabs.onUpdated.removeListener(onUpdated);
                sendResponse({ ok: true, tabId: createdTabId });
              }
            };
            chrome.tabs.onUpdated.addListener(onUpdated);
            // setTimeout(async () => {
            //   try {
            //     chrome.tabs.onUpdated.removeListener(onUpdated);
            //   } catch (e) {}
            //   sendResponse({ ok: true, tabId: createdTabId });
            // }, 10000);
          });
        // }
      } catch (e) {
        sendResponse({ ok: false, error: String(e) });
      }
    })();
    return true; // async
  }

  if (msg.action == "executeAcriptBg") {
    let csrf = msg.csrfToken;
    let tabId = msg.tabId;
    if (!tabId) {
      console.warn("executeAcriptBg called without tabId");
      return;
    }
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: async (csrfArg) => {
        try {
          const headers = new Headers();
          if (csrfArg) headers.set("csrf-token", csrfArg);
          headers.set("x-restli-protocol-version", "2.0.0");
          headers.set("x-li-lang", "en_US");
          headers.set("accept", "application/json");

          const resp = await fetch("/voyager/api/me", { credentials: "include", headers });
          if (!resp.ok) {
            let snippet = "";
            try { snippet = (await resp.text()).slice(0, 200); } catch (e) { }
            return { ok: false, status: resp.status, statusText: resp.statusText, snippet };
          }
          const json = await resp.json();

          const mini = json?.miniProfile || json;
          const first = (mini?.firstName?.localized && Object.values(mini.firstName.localized)[0]) || mini?.firstName || null;
          const last = (mini?.lastName?.localized && Object.values(mini.lastName.localized)[0]) || mini?.lastName || null;
          const publicId = mini?.publicIdentifier || json?.publicIdentifier || null;
          const profileUrn = mini?.dashEntityUrn || mini?.entityUrn || json?.entityUrn || null;

          // try to extract image
          let imageUrl = null;
          const pic = mini?.picture?.["com.linkedin.common.VectorImage"] || mini?.profilePicture?.["com.linkedin.common.VectorImage"] || json?.profilePicture?.["com.linkedin.common.VectorImage"];
          if (pic && pic.rootUrl && pic.artifacts && pic.artifacts.length) {
            imageUrl = pic.rootUrl + pic.artifacts[0].fileIdentifyingUrlPathSegment;
          }

          return { ok: true, data: { firstName: first, lastName: last, publicId, profileUrn, imageUrl }, raw: json };
        } catch (err) {
          return { ok: false, error: String(err) };
        }
      },
      args: [csrf]
    });
    const r = res?.result;
    console.log("result is: ", r)
    if (r && r.ok) {
      chrome.storage.local.set({ userData: r }, () => {
        chrome.tabs.sendMessage(tabId, { action: "profileVerified", payload: r });
      });
    } else {
      chrome.tabs.sendMessage(tabId, { action: "profileVerifyFailed", payload: r });
    }
  }
});


function linkedinTabListener(tabId, changeInfo, tab) {
  chrome.storage.local.get(['opendLinkedinTabId'], async function (res) {
    let linkedinTabId = res.opendLinkedinTabId

    if (changeInfo.status === "complete" && tabId === linkedinTabId) {
      chrome.tabs.sendMessage(linkedinTabId, { action: "getQueryId" });
      chrome.tabs.onUpdated.removeListener(linkedinTabListener);
    }
  })
}


