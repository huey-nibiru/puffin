/**
 * Puffin Live Chat Widget
 * Embeddable chat widget for customer support
 */
(function() {
  'use strict';

  const config = window.PuffinChatConfig || {};
  const workspaceId = config.workspaceId;
  const widgetToken = config.widgetToken;
  const apiUrl = config.apiUrl || '/api/livechat';

  if (!workspaceId || !widgetToken) {
    console.error('PuffinChat: Missing workspaceId or widgetToken');
    return;
  }

  let sessionId = localStorage.getItem('puffin-session-id');
  if (!sessionId) {
    sessionId = `session-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    localStorage.setItem('puffin-session-id', sessionId);
  }

  const visitorId = localStorage.getItem('puffin-visitor-id') || 
    `visitor-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  localStorage.setItem('puffin-visitor-id', visitorId);

  // Widget state
  let isOpen = false;
  let visitorEmail = localStorage.getItem('puffin-visitor-email') || '';
  let visitorName = localStorage.getItem('puffin-visitor-name') || '';
  let lastPoll = Date.now();

  // Create widget UI
  const widgetHtml = `
    <div id="puffin-chat-widget" style="position:fixed;bottom:20px;right:20px;z-index:9999;font-family:sans-serif;">
      <div id="puffin-chat-bubble" style="width:60px;height:60px;border-radius:30px;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.15);">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
      </div>
      <div id="puffin-chat-window" style="display:none;width:360px;height:520px;border-radius:12px;background:#fff;box-shadow:0 4px 24px rgba(0,0,0,0.2);overflow:hidden;flex-direction:column;">
        <div style="padding:16px;background:#000;color:#fff;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-weight:600;">Chat Support</span>
          <button id="puffin-chat-close" style="background:none;border:none;color:#fff;cursor:pointer;font-size:20px;">&times;</button>
        </div>
        <div id="puffin-chat-messages" style="flex:1;overflow-y:auto;padding:16px;background:#f5f5f5;"></div>
        <div id="puffin-chat-form" style="display:none;padding:16px;border-top:1px solid #e0e0e0;">
          <input id="puffin-chat-name" placeholder="Your name" style="width:100%;padding:8px;margin-bottom:8px;border:1px solid #ddd;border-radius:4px;">
          <input id="puffin-chat-email" placeholder="Email address" type="email" style="width:100%;padding:8px;margin-bottom:8px;border:1px solid #ddd;border-radius:4px;">
          <button id="puffin-chat-start" style="width:100%;padding:10px;background:#000;color:#fff;border:none;border-radius:4px;cursor:pointer;font-weight:600;">Start Chat</button>
        </div>
        <div id="puffin-chat-input-area" style="display:none;padding:12px;border-top:1px solid #e0e0e0;">
          <div style="display:flex;gap:8px;">
            <input id="puffin-chat-input" placeholder="Type a message..." style="flex:1;padding:10px;border:1px solid #ddd;border-radius:4px;">
            <button id="puffin-chat-send" style="padding:10px 16px;background:#000;color:#fff;border:none;border-radius:4px;cursor:pointer;font-weight:600;">Send</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', widgetHtml);

  const bubble = document.getElementById('puffin-chat-bubble');
  const window = document.getElementById('puffin-chat-window');
  const closeBtn = document.getElementById('puffin-chat-close');
  const messages = document.getElementById('puffin-chat-messages');
  const form = document.getElementById('puffin-chat-form');
  const inputArea = document.getElementById('puffin-chat-input-area');
  const nameInput = document.getElementById('puffin-chat-name');
  const emailInput = document.getElementById('puffin-chat-email');
  const startBtn = document.getElementById('puffin-chat-start');
  const messageInput = document.getElementById('puffin-chat-input');
  const sendBtn = document.getElementById('puffin-chat-send');

  // Load saved visitor info
  nameInput.value = visitorName;
  emailInput.value = visitorEmail;

  bubble.addEventListener('click', () => {
    isOpen = !isOpen;
    window.style.display = isOpen ? 'flex' : 'none';
    bubble.style.display = isOpen ? 'none' : 'flex';
    
    if (isOpen) {
      if (visitorEmail) {
        inputArea.style.display = 'block';
        form.style.display = 'none';
        poll();
      } else {
        form.style.display = 'block';
        inputArea.style.display = 'none';
      }
    }
  });

  closeBtn.addEventListener('click', () => {
    isOpen = false;
    window.style.display = 'none';
    bubble.style.display = 'flex';
  });

  startBtn.addEventListener('click', () => {
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    
    if (!email || !email.includes('@')) {
      alert('Please enter a valid email address');
      return;
    }

    visitorName = name;
    visitorEmail = email;
    localStorage.setItem('puffin-visitor-name', name);
    localStorage.setItem('puffin-visitor-email', email);

    form.style.display = 'none';
    inputArea.style.display = 'block';
    addMessage('system', 'Chat started. How can we help you?');
    poll();
  });

  sendBtn.addEventListener('click', sendMessage);
  messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendMessage();
  });

  async function sendMessage() {
    const text = messageInput.value.trim();
    if (!text) return;

    addMessage('visitor', text);
    messageInput.value = '';

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Workspace-Id': workspaceId,
          'X-Widget-Token': widgetToken,
        },
        body: JSON.stringify({
          messageId: `msg-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          sessionId: sessionId,
          visitorId: visitorId,
          visitorEmail: visitorEmail,
          visitorName: visitorName,
          text: text,
          timestamp: Date.now(),
          widgetToken: widgetToken,
        }),
      });

      if (!response.ok) {
        addMessage('system', 'Failed to send message. Please try again.');
      }
    } catch (error) {
      console.error('Send error:', error);
      addMessage('system', 'Connection error. Please check your internet.');
    }
  }

  async function poll() {
    if (!isOpen) return;

    try {
      const response = await fetch(
        `${apiUrl}?sessionId=${sessionId}&since=${lastPoll}`,
        {
          headers: {
            'X-Workspace-Id': workspaceId,
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        data.messages?.forEach(msg => {
          if (msg.from !== visitorEmail) {
            addMessage('agent', msg.text);
          }
        });
        lastPoll = Date.now();
      }
    } catch (error) {
      console.error('Poll error:', error);
    }

    setTimeout(poll, 2000);
  }

  function addMessage(role, text) {
    const msgDiv = document.createElement('div');
    msgDiv.style.cssText = `
      margin-bottom:12px;
      padding:8px 12px;
      border-radius:8px;
      max-width:80%;
      ${role === 'visitor' ? 'margin-left:auto;background:#000;color:#fff;' : 'background:#fff;'}
      ${role === 'system' ? 'text-align:center;font-size:12px;color:#666;background:transparent;' : ''}
    `;
    msgDiv.textContent = text;
    messages.appendChild(msgDiv);
    messages.scrollTop = messages.scrollHeight;
  }
})();
