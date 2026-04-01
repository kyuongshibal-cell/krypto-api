require("dotenv").config()
const express = require("express")
const fs = require("fs")
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } = require("discord.js")

// ─── FILE-BASED KEY STORE ─────────────────────────
const KEYS_FILE = "./keys.json"

function loadKeys() {
    if (!fs.existsSync(KEYS_FILE)) return new Set()
    try {
        const data = JSON.parse(fs.readFileSync(KEYS_FILE, "utf8"))
        return new Set(data)
    } catch {
        return new Set()
    }
}

function saveKeys() {
    fs.writeFileSync(KEYS_FILE, JSON.stringify([...validKeys]))
}

const validKeys = loadKeys()
console.log(`[Keys] Loaded ${validKeys.size} keys from disk`)

// ─── EXPRESS API ──────────────────────────────────
const app = express()
app.use(express.json())

app.get("/", (req, res) => res.send("Kryptonite API is running"))

app.get("/validate", (req, res) => {
    const { key } = req.query
    if (!key) return res.json({ valid: false })
    console.log(`[Validate] Key: ${key} | Valid: ${validKeys.has(key)}`)
    res.json({ valid: validKeys.has(key) })
})

app.post("/addkey", (req, res) => {
    const { key, secret } = req.query
    if (secret !== process.env.BOT_SECRET) {
        return res.status(403).json({ ok: false, reason: "bad secret" })
    }
    validKeys.add(key)
    saveKeys()
    console.log(`[Key Added] ${key} | Total: ${validKeys.size}`)
    res.json({ ok: true })
})

app.post("/removekey", (req, res) => {
    const { key, secret } = req.query
    if (secret !== process.env.BOT_SECRET) {
        return res.status(403).json({ ok: false, reason: "bad secret" })
    }
    validKeys.delete(key)
    saveKeys()
    console.log(`[Key Removed] ${key} | Total: ${validKeys.size}`)
    res.json({ ok: true })
})

app.listen(3000, () => console.log("[API] Running on port 3000"))

// ─── KEY GENERATOR ────────────────────────────────
function generateKey() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    const rand = (len) => Array.from({length: len}, () => chars[Math.floor(Math.random() * chars.length)]).join("")
    return `KRYPTON-${rand(4)}-${rand(4)}-${rand(4)}`
}

// ─── DISCORD BOT ──────────────────────────────────
const client = new Client({ intents: [GatewayIntentBits.Guilds] })

client.once("ready", async () => {
    console.log(`[Bot] Logged in as ${client.user.tag}`)

    const commands = [
        new SlashCommandBuilder()
            .setName("genkey")
            .setDescription("Generate a Kryptonite key")
            .addUserOption(opt =>
                opt.setName("user")
                    .setDescription("User to send the key to")
                    .setRequired(false)),
        new SlashCommandBuilder()
            .setName("revokekey")
            .setDescription("Revoke an existing key")
            .addStringOption(opt =>
                opt.setName("key")
                    .setDescription("The key to revoke")
                    .setRequired(true)),
        new SlashCommandBuilder()
            .setName("listkeys")
            .setDescription("List all active keys"),
    ].map(c => c.toJSON())

    const rest = new REST({ version: "10" }).setToken(process.env.BOT_TOKEN)
    await rest.put(
        Routes.applicationGuildCommands(client.user.id, process.env.GUILD_ID),
        { body: commands }
    )
    console.log("[Bot] Slash commands registered")
})

client.on("interactionCreate", async (interaction) => {
    if (!interaction.isChatInputCommand()) return

    const hasRole = interaction.member.roles.cache.has(process.env.KEYGEN_ROLE_ID)
    if (!hasRole) {
        return interaction.reply({ content: "❌ You don't have permission.", ephemeral: true })
    }

    // /genkey
    if (interaction.commandName === "genkey") {
        const targetUser = interaction.options.getUser("user") || interaction.user
        const key = generateKey()

        await fetch(`https://kryptonite-ap1.onrender.com/addkey?key=${key}&secret=${process.env.BOT_SECRET}`, {
    method: "POST"
        })

        try {
            await targetUser.send(`🔑 **Your Kryptonite Key**\n\`\`\`${key}\`\`\`\n> Do not share this with anyone.`)
            await interaction.reply({ content: `✅ Key sent to **${targetUser.username}** via DM.`, ephemeral: true })
        } catch {
            await interaction.reply({ content: `✅ Key generated (DMs closed):\n\`\`\`${key}\`\`\``, ephemeral: true })
        }

        console.log(`[Key Generated] ${key} for ${targetUser.username}`)
    }

    // /revokekey
    if (interaction.commandName === "revokekey") {
        const key = interaction.options.getString("key")
        await fetch(`https://kryptonite-ap1.onrender.com/removekey?key=${key}&secret=${process.env.BOT_SECRET}`, { method: "POST" })
            method: "POST"
        await interaction.reply({ content: `✅ Key \`${key}\` revoked.`, ephemeral: true })
    }

    // /listkeys
    if (interaction.commandName === "listkeys") {
        const keys = [...validKeys]
        if (keys.length === 0) {
            return interaction.reply({ content: "No active keys.", ephemeral: true })
        }
        const list = keys.map((k, i) => `${i+1}. \`${k}\``).join("\n")
        await interaction.reply({ content: `**Active Keys (${keys.length}):**\n${list}`, ephemeral: true })
    }
})

client.login(process.env.BOT_TOKEN)