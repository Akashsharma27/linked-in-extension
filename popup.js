// popup.js
// import { saveProfile, saveChats, getAllChats, getAllProfiles, clearAll } from './chatsDB.js';

const verifyBtn = document.getElementById('verifyBtn');
const openLinkedInBtn = document.getElementById('openLinkedInBtn');
const statusEl = document.getElementById('status');
const profileArea = document.getElementById('profileArea');
const profileImg = document.getElementById('profileImg');
const profileNameEl = document.getElementById('profileName');
const profileIdEl = document.getElementById('profileId');
const continueBtn = document.getElementById('continueBtn');
const exportBtn = document.getElementById('exportBtn');
const clearBtn = document.getElementById('clearBtn');
const postButtons = document.getElementById('postButtons');
const previewText = document.getElementById('previewText');

function setStatus(txt) { statusEl.textContent = txt; }
function preview(obj) { previewText.textContent = (typeof obj === 'string') ? obj : JSON.stringify(obj, null, 2); }

// Listen for messages from content.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "startFetchingMessegs") {
    chrome.storage.local.get(['userData', 'usersQueryId'], async function (res) {
      let profileUrn = res.userData.data.profileUrn
      let publicId = res.userData.data.publicId
      let userQueryIds = res.usersQueryId
      const jsId = await getCookie("JSESSIONID");
      const mailboxUrn = profileUrn;
      const csrf = jsId.value.replace(/"/g, '');

      userQueryIds.filter(async item => {
        if (item.publicId == publicId) {
          try {
            const chats = await getAllChats(csrf, mailboxUrn);
            console.log("Chats:", chats);
          } catch (err) {
            console.error("Error fetching chats:", err);
          }
        }
      })
    })
  }
});


// cookie helper
function getCookie(name) {
  return new Promise((resolve) => {
    chrome.cookies.get({ url: "https://www.linkedin.com", name }, (cookie) => {
      resolve(cookie || null);
    });
  });
}
function buildCsrf(raw) {
  if (!raw) return null;
  let v = raw.replace(/^"|"$/g, "");
  if (v.startsWith("ajax:")) return v;
  return "ajax:" + v;
}

// find or create linkedin tab (non-active)
async function findOrCreateLinkedInTab() {
  const tabs = await chrome.tabs.query({ url: "*://*.linkedin.com/*" });
  if (tabs && tabs.length) {
    for (const t of tabs) if (t.status === "complete") return t;
    return tabs[0];
  }
  return new Promise((resolve, reject) => {
    chrome.tabs.create({ url: "https://www.linkedin.com", active: false }, (tab) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
      const tabId = tab.id;
      const onUpdated = (id, changeInfo, updatedTab) => {
        if (id === tabId && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(onUpdated);
          resolve(updatedTab);
        }
      };
      chrome.tabs.onUpdated.addListener(onUpdated);
      setTimeout(async () => {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        try { resolve(await chrome.tabs.get(tabId)); } catch (e) { resolve(tab); }
      }, 10000);
    });
  });
}

// --- VERIFY ACCOUNT (on Verify button)
let lastVerifiedProfile = null;

verifyBtn.addEventListener('click', async () => {
  verifyBtn.disabled = true;
  setStatus("Checking cookies...");
  profileArea.style.display = 'none';
  preview("...");

  try {
    const js = await getCookie("JSESSIONID");
    if (!js) {
      setStatus("JSESSIONID not found. Please login to LinkedIn in this browser and try again.");
      verifyBtn.disabled = false;
      return;
    }
    const csrf = buildCsrf(js.value);
    setStatus("Found JSESSIONID. Opening/using a LinkedIn tab...");

    const tab = await findOrCreateLinkedInTab();
    setStatus(`Using tab ${tab.id}. Verifying session...`);

    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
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
    console.log("r is hre: ", r)
    if (!r) {
      setStatus("No response from LinkedIn tab.");
      verifyBtn.disabled = false;
      return;
    }
    if (!r.ok) {
      setStatus(`Verification failed: HTTP ${r.status || ""} ${r.statusText || ""}. ${r.snippet || r.error || ""}`);
      preview(r.snippet || r.error || "");
      verifyBtn.disabled = false;
      return;
    }

    chrome.storage.local.set({ userData: r }, function () {
      showUserData()
    })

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
  } catch (e) {
    setStatus("Error during verification: " + String(e));
    console.error(e);
  } finally {
    verifyBtn.disabled = false;
  }
});

// open LinkedIn visible
openLinkedInBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: "https://www.linkedin.com/messaging/", active: true });
});

// --- CONTINUE: fetch chats and save profile + chats
// continueBtn.addEventListener('click', async () => {
//   if (!lastVerifiedProfile) {
//     setStatus("No verified profile. Click Verify first.");
//     return;
//   }
//   continueBtn.disabled = true;
//   setStatus("Fetching conversations and messages (this can take some seconds)...");

//   try {
//     const jsId = await getCookie("JSESSIONID");
//     if (!jsId) {
//       setStatus("JSESSIONID not found. Please login to LinkedIn in this browser and try again.");
//       verifyBtn.disabled = false;
//       return;
//     }
//     const csrf = buildCsrf(jsId.value).replace(/"/g, "");
//     const tab = await findOrCreateLinkedInTab();
//     console.log("csrf: ", csrf)

//     const [res] = await chrome.scripting.executeScript({
//       target: { tabId: tab.id },
//       func: async (convPageSizeArg, msgPageSizeArg, csrfToken) => {
//         try {
//           const headers = new Headers();
//           headers.set("csrf-token", csrfToken);
//           headers.set("x-restli-protocol-version", "2.0.0");
//           headers.set("accept", "application/json");
//           headers.set("x-li-lang", "en_US");

//           async function fetchJson(url) {
//             const r = await fetch(url, { credentials: "include", headers });
//             if (!r.ok) {
//               const txt = await r.text().catch(() => "");
//               throw { status: r.status, text: txt.slice(0, 200) };
//             }
//             return r.json();
//           }

//           // conversations
//           const convs = [];
//           let start = 0;
//           while (true) {
//             const url = `https://www.linkedin.com/voyager/api/messaging/conversations?count=${convPageSizeArg}&start=${start}`;
//             const page = await fetchJson(url);
//             const items = page?.elements || [];
//             convs.push(...items);
//             if (!items.length || items.length < convPageSizeArg) break;
//             start += convPageSizeArg;
//             if (start > 1000) break;
//           }

//           const out = [];
//           for (const conv of convs) {
//             const convUrn = conv.entityUrn || conv.conversationUrn || conv.key || conv.id;
//             if (!convUrn) continue;
//             const enc = encodeURIComponent(convUrn);
//             const messages = [];
//             let mstart = 0;
//             while (true) {
//               const url = `https://www.linkedin.com/voyager/api/messaging/conversations/${enc}/events?count=${msgPageSizeArg}&start=${mstart}`;
//               try {
//                 const page = await fetchJson(url);
//                 const elems = page?.elements || [];
//                 for (const ev of elems) {
//                   const text = ev?.eventContent?.['com.linkedin.voyager.messaging.event.MessageEvent']?.attributedBody?.text
//                     || ev?.eventContent?.['com.linkedin.voyager.messaging.event.MessageEvent']?.body?.text
//                     || null;
//                   messages.push({
//                     urn: ev?.entityUrn || null,
//                     createdAt: ev?.createdAt || ev?.createdTime || null,
//                     from: ev?.from?.miniProfile?.entityUrn || ev?.from || null,
//                     text,
//                     raw: ev
//                   });
//                 }
//                 if (!elems.length || elems.length < msgPageSizeArg) break;
//                 mstart += msgPageSizeArg;
//                 if (mstart > 2000) break;
//               } catch (errEv) {
//                 messages.push({ error: true, info: errEv });
//                 break;
//               }
//             }
//             out.push({ conversationUrn: convUrn, summary: conv, messages });
//           }

//           return { ok: true, conversations: out, count: out.length };
//         } catch (err) {
//           return { ok: false, error: err };
//         }
//       },
//       args: [20, 50, csrf]
//     });


//     const r = res?.result;
//     console.log("result is: ", r)
//     if (!r) {
//       setStatus("No response from page script.");
//       continueBtn.disabled = false;
//       return;
//     }
//     if (!r.ok) {
//       setStatus("Fetch failed: " + JSON.stringify(r.error).slice(0, 300));
//       preview(r.error);
//       continueBtn.disabled = false;
//       return;
//     }

//     setStatus(`Fetched ${r.count} conversations. Saving to storage...`);

//     // prepare profile object to save
//     const profileToSave = {
//       id: lastVerifiedProfile.id,
//       name: lastVerifiedProfile.name,
//       profileUrn: lastVerifiedProfile.profileUrn,
//       publicId: lastVerifiedProfile.id,
//       imageUrl: lastVerifiedProfile.imageUrl,
//       raw: lastVerifiedProfile.raw
//     };

//     // transform convs to storable chats (id = conversationUrn)
//     const chatsToSave = r.conversations.map(c => ({
//       id: c.conversationUrn,
//       summary: c.summary,
//       lastActivity: c.summary?.sortableDate || null,
//       messages: c.messages
//     }));

//     console.log("chats to save: ", chatsToSave)
//     await saveProfile(profileToSave);
//     await saveChats(chatsToSave);

//     setStatus(`Saved profile and ${chatsToSave.length} conversations to IndexedDB.`);
//     preview({ profile: profileToSave, firstConversationPreview: (chatsToSave[0] && { id: chatsToSave[0].id, messagesCount: chatsToSave[0].messages.length }) || null });

//     postButtons.style.display = 'block';
//   } catch (e) {
//     console.error(e);
//     setStatus("Error fetching/saving: " + String(e));
//     preview(String(e));
//   } finally {
//     continueBtn.disabled = false;
//   }
// });

continueBtn.addEventListener("click", async () => {
  // Get active LinkedIn tab
  console.log("click on continue")
  chrome.storage.local.get(['userData', 'usersQueryId'], async function (res) {
    let profileUrn = res.userData.data.profileUrn
    let publicId = res.userData.data.publicId
    let userQueryIds = res.usersQueryId
    const jsId = await getCookie("JSESSIONID");
    const mailboxUrn = profileUrn;
    const csrf = jsId.value.replace(/"/g, '');

    userQueryIds.filter(async item => {
      if (item.publicId == publicId) {
        try {
          const chats = await getAllChats(csrf, mailboxUrn);
          console.log("Chats:", chats);
        } catch (err) {
          console.error("Error fetching chats:", err);
        }
      } else {
        chrome.tabs.query({ active: true, currentWindow: true }, async tabs => {
          const tab = tabs[0];
          console.log("tab: ", tab)
          chrome.runtime.sendMessage({ action: "openLinkedinTab" })

        });
      }
    })
  })

});

function showUserData() {
  chrome.storage.local.get(['userData', 'usersQueryId'], function (res) {
    const p = res.userData.data;
    console.log(res.userData.data)
    console.log("all data in popup: ", res)
    lastVerifiedProfile = { id: p.publicId || p.profileUrn || "me", name: (p.firstName || "") + " " + (p.lastName || ""), imageUrl: p.imageUrl || null, profileUrn: p.profileUrn || null, raw: res.userData.raw };
    profileNameEl.textContent = lastVerifiedProfile.name;
    profileIdEl.textContent = `Public ID: ${p.publicId || "N/A"}`;
    if (lastVerifiedProfile.imageUrl) {
      profileImg.src = lastVerifiedProfile.imageUrl;
      profileImg.style.display = 'block';
    } else {
      profileImg.style.display = 'none';
      profileImg.src = "";
    }
    profileArea.style.display = 'block';
    postButtons.style.display = 'none';
    setStatus("Verified. Review your profile details, then click Continue to fetch chats and save.");
    preview(res.userData.raw);
  })

}

document.addEventListener("DOMContentLoaded", () => {
  console.log("Popup opened!");
  // chrome.storage.local.set({'usersQueryId':[]})
  showUserData();
});
// EXPORT
// exportBtn.addEventListener('click', async () => {
//   setStatus("Preparing


async function getAllChats(csrf, mailboxUrn) {
  const conversationsResp = await fetchConversations(csrf, mailboxUrn);

  // Extract conversations array
  const conversations = conversationsResp?.data?.messengerConversationsBySyncToken?.elements || [];
  console.log("Total conversations:", conversations);
  showConversation(conversations);
  const allChats = [];

  // for (const conv of conversations) {
  //   const convUrn = conv?.entityUrn || conv?.conversation?.entityUrn;
  //   if (!convUrn) continue;

  //   // fetch messages
  //   const messagesResp = await fetchMessages(csrf, convUrn);
  //   const messages = messagesResp?.data?.messengerEvents?.elements || [];

  //   allChats.push({
  //     conversation: conv,
  //     messages: messages
  //   });
  // }

  return allChats;
}

async function fetchMessages(csrf, conversationUrn, count = 50) {
  const headers = new Headers();
  headers.set("csrf-token", csrf);
  headers.set("x-restli-protocol-version", "2.0.0");
  headers.set("accept", "application/json");
  headers.set("x-li-lang", "en_US");

  const queryId = "messengerMessages.29de52858e0fd96b4168ff9be9362b5e"; // apne DevTools se lo

  const variables = `(conversationUrn:${encodeURIComponent(conversationUrn)},count:${count},eventTypes:List(MESSAGE))`;

  const url = `https://www.linkedin.com/voyager/api/voyagerMessagingGraphQL/graphql?queryId=${queryId}&variables=${variables}`;

  const res = await fetch(url, { credentials: "include", headers });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return await res.json();
}

async function fetchConversations(csrf, mailboxUrn) {
  const headers = new Headers();
  headers.set("csrf-token", csrf);
  headers.set("x-restli-protocol-version", "2.0.0");
  headers.set("accept", "application/json");
  headers.set("x-li-lang", "en_US");

  const queryId = "messengerConversations.f0873b936b43ed663997b215b2c28359";

  // GraphQL variables (simple format)
  const variables = `(mailboxUrn:${encodeURIComponent(mailboxUrn)},count:20,lastUpdatedBefore:${Date.now()})`;

  const url = `https://www.linkedin.com/voyager/api/voyagerMessagingGraphQL/graphql?queryId=${queryId}&variables=${variables}`;

  const res = await fetch(url, { credentials: "include", headers });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return await res.json();
}

function showConversation(conversations){
  for (let i = 0; i < conversations.length; i++) {
    const eachConvo = conversations[i];
    console.log("data: ",eachConvo.messages.elements[0].body.text)
  }
}