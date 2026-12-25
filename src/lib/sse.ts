export async function streamSsePost(
  url: string,
  body: Record<string, unknown>,
  onEvent: (event: string, data: unknown) => void,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    let errorMessage = `Request failed with status ${response.status}.`;
    try {
      const json = await response.json();
      if (typeof json?.error === 'string') errorMessage = json.error;
      if (typeof json?.message === 'string') errorMessage = json.message;
    } catch {
      // Fallback to HTTP status message
    }
    throw new Error(errorMessage);
  }

  if (!response.body) {
    throw new Error('Streaming response body was unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processFrames = (rawFrames: string[]) => {
    for (const frame of rawFrames) {
      if (!frame.trim()) continue;
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const line of frame.split('\n')) {
        if (line.startsWith(':')) continue; // Skip SSE keepalive comments
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) continue;
      const rawData = dataLines.join('\n');
      try {
        onEvent(eventName, JSON.parse(rawData));
      } catch {
        onEvent(eventName, rawData);
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      // Flush any trailing bytes left in the buffer without a trailing \n\n
      if (buffer.trim()) {
        processFrames(buffer.replace(/\r\n/g, '\n').split('\n\n'));
      }
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    buffer = buffer.replace(/\r\n/g, '\n');

    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    processFrames(frames);
  }
}
