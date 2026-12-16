async function assistantRequest(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });
  } catch {
    throw new Error(
      'Unable to reach MediTrack AI Assistant right now. Make sure the backend server is running (npm run dev:mail).'
    );
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    throw new Error('Received an unexpected response from the assistant server.');
  }

  if (!response.ok) {
    throw new Error(data.error || 'Assistant request failed.');
  }
  return data;
}

export async function sendAssistantMessage({ conversationId, message, clientSnapshot }) {
  return assistantRequest('/api/assistant/chat', {
    method: 'POST',
    body: JSON.stringify({ conversationId, message, clientSnapshot }),
  });
}

export async function fetchAssistantHistory() {
  return assistantRequest('/api/assistant/history', { method: 'GET' });
}

export async function fetchAssistantConversation(conversationId) {
  return assistantRequest(`/api/assistant/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'GET',
  });
}

export async function deleteAssistantConversation(conversationId) {
  return assistantRequest(`/api/assistant/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
  });
}

export async function clearAllAssistantHistory() {
  return assistantRequest('/api/assistant/history', {
    method: 'DELETE',
  });
}

export async function syncPatientSnapshotToBackend(payload) {
  return assistantRequest('/api/patient/sync', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}
