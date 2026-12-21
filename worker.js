
const DISCORD_API = "https://discord.com/api/v10";
const VERSION = "GPTB-1.1";

const OFF_TOPIC =
  "GPTBot is currently not capable of answering off-topic questions, please wait until the AI Update of the server to get served by an AI capable.";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function verifyDiscordRequest(request, body, publicKey) {
  const signature = request.headers.get("X-Signature-Ed25519");
  const timestamp = request.headers.get("X-Signature-Timestamp");

  if (!signature || !timestamp) return false;

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      hexToBytes(publicKey),
      { name: "Ed25519" },
      false,
      ["verify"]
    );

    return await crypto.subtle.verify(
      { name: "Ed25519" },
      key,
      hexToBytes(signature),
      new TextEncoder().encode(timestamp + body)
    );
  } catch {
    return false;
  }
}

function card(title, description, accent = 0x2389E8) {
  return {
    flags: 32768 | 64,
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 17,
        accent_color: accent,
        components: [
          {
            type: 10,
            content: `# ${title}\n\n${description}`
          }
        ]
      }
    ]
  };
}

function answerQuestion(question) {
  const q = question.toLowerCase();

  // OWNER INFORMATION
  if (
    /\b(owner|creator|admin|founder|crystal|who made|who owns)\b/.test(q)
  ) {
    return {
      title: "About the Owner",
      description:
        "Crystal is the creator behind this server's custom bot systems, including TokenBot and LobbyBot. Crystal also works on Discord bot development and server projects.",
      accent: 0x2389E8
    };
  }

  // TOKENBOT INFORMATION
  if (
    /\b(tokenbot|token bot|tokens|token balance|tokenbalance|tokenbal|reward|claim|requestbuy|buy request|register|unregister|reregister)\b/.test(q)
  ) {
    return {
      title: "About TokenBot",
      description:
        "TokenBot is the server's token management system. Members can check their balances, register platform usernames, submit buy requests and claim available rewards. Moderators can also manage token balances.",
      accent: 0x2389E8
    };
  }

  // LOBBYBOT INFORMATION
  if (
    /\b(lobbybot|lobby bot|lobby|create lobby|resend|lobby settings|lobby delete|lobby creation)\b/.test(q)
  ) {
    return {
      title: "About LobbyBot",
      description:
        "LobbyBot allows members to create and manage lobbies through an interactive control panel. Its features include creating, resending, editing settings and deleting active lobbies.",
      accent: 0x2389E8
    };
  }

  // GPTBOT INFORMATION
  if (
    /\b(gptbot|gpt bot|ai update|ai bot|knowledge beta)\b/.test(q)
  ) {
    return {
      title: "About GPTBot",
      description:
        "GPTBot is the server's information assistant. During its Knowledge Beta, it can answer supported questions about the owner, TokenBot, LobbyBot and known server features. Its full AI capabilities are not enabled yet.",
      accent: 0x2389E8
    };
  }

  // GENERAL SERVER INFORMATION
  if (
    /\b(server|features|bots|systems|what can i do here|what is available)\b/.test(q)
  ) {
    return {
      title: "Server Information",
      description:
        "This server has custom bot systems, including TokenBot for token management, LobbyBot for lobby management and GPTBot for answering supported server-related questions.",
      accent: 0x2389E8
    };
  }

  return {
    title: "Error - Off-Topic",
    description: OFF_TOPIC,
    accent: 0xE04444
  };
}

async function registerCommand(env) {
  const command = {
    name: "gpt",
    description: "Ask GPTBot a server-related question",
    options: [
      {
        type: 3,
        name: "msg",
        description: "Your question",
        required: true,
        max_length: 1000
      }
    ]
  };

  const response = await fetch(
    `${DISCORD_API}/applications/${env.DISCORD_APPLICATION_ID}/guilds/${env.GUILD_ID}/commands`,
    {
      method: "POST",
      headers: {
        "Authorization": `Bot ${env.DISCORD_BOT_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(command)
    }
  );

  const result = await response.json();

  if (!response.ok) {
    return json({
      error: "Discord command registration failed",
      details: result
    }, response.status);
  }

  return json({
    bot: "GPTBot",
    status: "command registered",
    version: VERSION,
    command: "/gpt {msg}"
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return json({
        bot: "GPTBot",
        status: "online",
        version: VERSION
      });
    }

    if (url.pathname === "/version") {
      return json({
        bot: "GPTBot",
        version: VERSION,
        commands: ["/gpt {msg}"]
      });
    }

    if (url.pathname === "/register" && request.method === "POST") {
      const auth = request.headers.get("Authorization");

      if (auth !== `Bearer ${env.SETUP_SECRET}`) {
        return json({ error: "Unauthorized" }, 401);
      }

      return registerCommand(env);
    }

    if (url.pathname !== "/" || request.method !== "POST") {
      return json({ error: "Not found" }, 404);
    }

    const body = await request.text();

    if (!await verifyDiscordRequest(
      request,
      body,
      env.DISCORD_PUBLIC_KEY
    )) {
      return json({ error: "Invalid Discord signature" }, 401);
    }

    const interaction = JSON.parse(body);

    // Discord endpoint verification
    if (interaction.type === 1) {
      return json({ type: 1 });
    }

    if (interaction.type !== 2) {
      return json({ error: "Unsupported interaction" }, 400);
    }

    if (interaction.data?.name !== "gpt") {
      return json({ error: "Unknown command" }, 400);
    }

    // Channel restriction
    if (interaction.channel_id !== env.GPTBOT_CHANNEL_ID) {
      return json({
        type: 4,
        data: card(
          "Error - Wrong Channel",
          "GPTBot can only be used in #gptbot-general.",
          0xE04444
        )
      });
    }

    const question =
      interaction.data.options?.find(option => option.name === "msg")?.value || "";

    const answer = answerQuestion(question);

    return json({
      type: 4,
      data: card(
        answer.title,
        answer.description,
        answer.accent
      )
    });
  }
};
