export async function sendCaregiverInvitationEmail(invitation) {
  let response;
  try {
    response = await fetch('/api/send-caregiver-invitation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invitation),
    });
  } catch {
    throw new Error('Cannot reach the local mail API. Start it with npm run dev:mail, then retry.');
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('Local mail API is unavailable. Start it with npm run dev:mail, then retry.');
  }
  if (!response.ok) {
    throw new Error(result.error || 'The invitation email could not be sent.');
  }
  return result;
}
