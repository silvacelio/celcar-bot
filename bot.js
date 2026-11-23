const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const http = require('http');

let latestQRDataUrl = null;
let isConnected = false;

// Servidor Web para Nuvem (Health Check e visualização do QR Code)
const PORT = process.env.PORT || 3000;
const server = http.createServer((req, res) => {
    if (req.url === '/qr' || req.url === '/qr.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        if (isConnected) {
            res.end(`<!DOCTYPE html><html><body style="background:#0a0a1a;color:#fff;font-family:Arial;text-align:center;padding:50px;"><h1 style="color:#25d366;">✅ Cel-Car Conectado no WhatsApp!</h1><p>O robô já está ativo e atendendo clientes.</p></body></html>`);
        } else if (latestQRDataUrl) {
            res.end(`<!DOCTYPE html><html><body style="background:#0a0a1a;color:#fff;font-family:Arial;text-align:center;padding:30px;"><h1 style="color:#25d366;">Conectar Cel-Car WhatsApp</h1><p>Escaneie o QR Code com o WhatsApp da oficina:</p><img src="${latestQRDataUrl}" style="width:280px;height:280px;background:#fff;padding:15px;border-radius:12px;margin:20px auto;display:block;"><p style="color:#aaa;">WhatsApp > Aparelhos Conectados > Conectar aparelho</p><script>setTimeout(()=>location.reload(), 20000);</script></body></html>`);
        } else {
            res.end(`<!DOCTYPE html><html><body style="background:#0a0a1a;color:#fff;font-family:Arial;text-align:center;padding:50px;"><h2>Gerando QR Code...</h2><p>Aguarde alguns segundos e recarregue a página.</p><script>setTimeout(()=>location.reload(), 3000);</script></body></html>`);
        }
    } else {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html><html><body style="background:#0a0a1a;color:#fff;font-family:Arial;text-align:center;padding:50px;"><h1 style="color:#e74c3c;">🚗 Cel-Car Veículo — Robô WhatsApp</h1><p>Status: ${isConnected ? '<strong style="color:#25d366;">ONLINE (Conectado)</strong>' : '<strong style="color:#f39c12;">Aguardando Conexão</strong>'}</p><p><a href="/qr" style="color:#25d366;">Ver QR Code</a></p></body></html>`);
    }
});
server.listen(PORT, () => {
    console.log(`🌐 Servidor Web da Cel-Car rodando na porta ${PORT}`);
});

// Caminho do HTML do QR code para abrir no navegador local
const QR_HTML_PATH = path.resolve(__dirname, '..', 'qr.html');

const CONFIG = {
    nome: "Célio",
    oficina: "Cel-Car Veículo",
    profissao: "Funilaria e Pintura Automotiva",
    email: "celio_e_v@hotmail.com",
    telefone: "+55 (21) 97708-6841",
    disponibilidade: "Segunda a sexta, das 08:30 às 17:30. Sábado e domingo não abrimos.",
    localizacao: "Rua José dos Reis, 2047 — Inhaúma, Rio de Janeiro - RJ | CEP: 20760-245"
};

const RESPOSTAS = [
    {
        gatilhos: ["polimento", "polir", "cristalizado", "cristalizacao", "cristalização", "espelhamento"],
        resposta: `Fazemos! Polimento comum e cristalizado ✨\n\n💰 Valores para cada tipo: de R$ 250,00 a R$ 450,00 reais\n⏰ Prazo: pronto em 1 dia útil!\n💳 Pagamento no PIX ou Cartão (débito/crédito)\n\nSe quiser agendar ou tirar dúvidas, pode mandar aqui! 🚗`
    },
    {
        gatilhos: ["banho", "carro todo", "carro inteiro", "pintura completa", "geral"],
        resposta: `🚗 Banho de pintura completo na Cel-Car:\n\n💰 Valor: de R$ 2.500,00 a R$ 4.500,00\n⏰ Prazo: de 10 a 15 dias úteis\n💳 Pagamento: PIX ou Cartão!\n\nSeu carro sai novinho de fábrica! Manda uma foto do veículo aqui pra gente avaliar! 📸`
    },
    {
        gatilhos: ["peça", "peca", "peças", "pecas", "troca de peça", "troca de peca", "trocar peça", "troca peca", "parachoque", "para-choque", "capô", "capo", "paralama", "para-lama", "porta", "retrovisor"],
        resposta: `🔩 Peças e substituição na Cel-Car:\n\n✅ Fazemos a troca e alinhamento de peças danificadas\n🎨 Pintura de cada peça: de R$ 250,00 a R$ 500,00 reais (fica pronto em 1 a 3 dias úteis!)\n\n💳 Aceitamos PIX e Cartão!\nPode mandar fotos da peça ou do carro aqui! 📸`
    },
    {
        gatilhos: ["pintura", "pintar", "cor", "tinta", "retoque"],
        resposta: `🎨 Pintura automotiva na Cel-Car:\n\n🔹 Pintura de cada peça: R$ 250,00 a R$ 500,00 reais (1 a 3 dias úteis)\n🔹 Banho de pintura completo: R$ 2.500,00 a R$ 4.500,00 (10 a 15 dias úteis)\n\n✅ Tinta original e acabamento perfeito\n💳 Aceitamos PIX e Cartão!\nManda fotos do que precisa ser pintado! 📸`
    },
    {
        gatilhos: ["funilaria", "amassado", "batida", "bateu", "colisão", "colisao", "acident", "lanternagem", "desamassar"],
        resposta: `🔨 Funilaria completa na Cel-Car:\n\n✅ Reparo de amassados e batidas\n✅ Troca e alinhamento de peças\n✅ Desamassar sem danificar a pintura\n✅ Recuperação pós-acidente\n💳 Aceitamos PIX e Cartão!\n\nManda uma foto do amassado aqui que o Célio avalia pra você! 📸`
    },
    {
        gatilhos: ["risco", "arranhão", "arranhao", "arranhou", "riscou", "raspou"],
        resposta: `😱 Riscos e arranhões? A gente resolve!\n\n✅ Polimento pra riscos leves (R$ 250 a R$ 450)\n✅ Retoque ou pintura de peça pra riscos profundos (R$ 250 a R$ 500)\n\n💳 Aceitamos PIX e Cartão!\nManda uma foto do risco aqui! 📸`
    },
    {
        gatilhos: ["preço", "preco", "valor", "valores", "custo", "orçamento", "orcamento", "quanto custa", "tabela"],
        resposta: `💰 Tabela de valores da Cel-Car:\n\n✨ Polimento comum/cristalizado: R$ 250,00 a R$ 450,00\n🎨 Pintura de cada peça: R$ 250,00 a R$ 500,00\n🚗 Banho de pintura (geral): R$ 2.500,00 a R$ 4.500,00\n🔩 Troca de peças: sob avaliação\n\n💳 Formas de pagamento: PIX ou Cartão!\nManda foto do carro pra gente confirmar o orçamento certinho! 📸`
    },
    {
        gatilhos: ["pagamento", "pagar", "pix", "cartão", "cartao", "dinheiro", "parcela", "parcel", "débito", "debito", "crédito", "credito"],
        resposta: `💳 Formas de pagamento da Cel-Car:\n\n✅ PIX\n✅ Cartão de crédito\n✅ Cartão de débito\n✅ Dinheiro\n\nConsulte condições de parcelamento aqui com a gente!`
    },
    {
        gatilhos: ["prazo", "tempo", "demora", "dias", "quanto tempo", "entrega", "fica pronto"],
        resposta: `⏰ Prazos da Cel-Car:\n\n🔹 Polimento em geral: 1 dia útil\n🔹 Pintura por peça: 1 a 3 dias úteis\n🔹 Funilaria + pintura: 3 a 5 dias úteis\n🔹 Banho de pintura completo: 10 a 15 dias úteis`
    },
    {
        gatilhos: ["onde", "localização", "localizacao", "endereço", "endereco", "fica", "chegar", "cep", "rua", "bairro", "inhauma", "inhaúma"],
        resposta: `📍 A Cel-Car Veículo fica na:\n\n🏠 Rua José dos Reis, 2047\n🏘️ Inhaúma — Rio de Janeiro, RJ\n📮 CEP: 20760-245`
    },
    {
        gatilhos: ["horário", "horario", "agenda", "abre", "fecha", "funcionamento", "aberto", "sábado", "sabado", "domingo"],
        resposta: `🕐 Horário de funcionamento:\n\n📅 Segunda a sexta: 08:30 às 17:30\n🚫 Sábado e domingo: Fechado\n📍 Rua José dos Reis, 2047 — Inhaúma, RJ`
    },
    {
        gatilhos: ["seguro", "seguradora", "sinistro", "franquia"],
        resposta: `🛡️ Sim! Trabalhamos com atendimento a seguradoras!\n\nManda os dados do sinistro aqui que te orientamos em todo o processo!`
    },
    {
        gatilhos: ["serviço", "serviços", "servico", "fazem", "trabalham"],
        resposta: `🔧 Na Cel-Car Veículo fazemos:\n\n✨ Polimento comum e cristalizado\n🎨 Pintura por peça e banho completo\n🔩 Troca de peças danificadas\n🔨 Funilaria e recuperação de batidas\n🛡️ Retoques e reparo de riscos\n\n💳 Aceitamos PIX e Cartão!\nQual serviço seu carro precisa?`
    },
    {
        gatilhos: ["quem e voce", "quem e o celio", "sobre a oficina", "sobre voce", "quem sao voces", "apresentacao"],
        resposta: `Olá! Sou o Angente virtual da Cel-Car Veículo, a oficina do ${CONFIG.nome} especializada em Funilaria e Pintura Automotiva em Inhaúma - RJ! 🚗✨`
    },
    {
        gatilhos: ["oi", "ola", "olá", "eai", "eaí", "hey", "hello", "bom dia", "boa tarde", "boa noite", "salve"],
        resposta: `Olá! Tudo bem? 😊 Sou o Angente da Cel-Car Veículo!\n\nTrabalhamos com Funilaria, Pintura, Troca de Peças e Polimento.\n\nComo posso te ajudar hoje? 🚗🔧`
    },
    {
        gatilhos: ["obrigad", "valeu", "thanks", "brigad", "vlw", "tmj"],
        resposta: `De nada! 😊 A Cel-Car Veículo agradece seu contato. Se precisar de qualquer coisa, estamos por aqui! 🤙`
    },
    {
        gatilhos: ["tchau", "bye", "ate logo", "ate mais", "falou", "flw"],
        resposta: `Até mais! 👋 A Cel-Car Veículo agradece. Um abraço! 🚗✨`
    }
];

function extractText(msg) {
    if (!msg || !msg.message) return "";
    let m = msg.message;
    if (m.ephemeralMessage) m = m.ephemeralMessage.message;
    if (m.viewOnceMessage) m = m.viewOnceMessage.message;
    if (m.viewOnceMessageV2) m = m.viewOnceMessageV2.message;
    if (m.documentWithCaptionMessage) m = m.documentWithCaptionMessage.message;

    return m.conversation ||
           m.extendedTextMessage?.text ||
           m.imageMessage?.caption ||
           m.videoMessage?.caption ||
           m.documentMessage?.caption ||
           "";
}

function getResponse(msg) {
    const lower = msg.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    let bestMatch = null;
    let maxScore = 0;

    for (let i = 0; i < RESPOSTAS.length; i++) {
        const r = RESPOSTAS[i];
        for (const g of r.gatilhos) {
            const gNorm = g.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            if (lower.includes(gNorm)) {
                const score = (gNorm.length * 10) + (RESPOSTAS.length - i);
                if (score > maxScore) {
                    maxScore = score;
                    bestMatch = r;
                }
            }
        }
    }

    if (bestMatch) {
        return bestMatch.resposta;
    }

    // Fallback completo e prestativo: apresenta os serviços e tabela da oficina
    return `Olá! 👋 Sou o Angente virtual da *Cel-Car Veículo* (Oficina do Célio) 🚗🔧\n\nPosso te ajudar com:\n\n✨ *Polimento em geral:* R$ 250,00 a R$ 450,00 (1 dia útil)\n🎨 *Pintura de peça:* R$ 250,00 a R$ 500,00 (1 a 3 dias úteis)\n🚗 *Banho de pintura completo:* R$ 2.500,00 a R$ 4.500,00 (10 a 15 dias úteis)\n🔩 *Troca de peças e funilaria:* sob avaliação\n📍 *Endereço:* Rua José dos Reis, 2047 — Inhaúma, RJ\n💳 *Pagamento:* PIX ou Cartão\n\nQual serviço você precisa? Ou se preferir, mande uma foto do seu carro aqui que o Célio já avalia pra você! 📸`;
}

function salvarQRHtml(qrBase64) {
    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <title>Escanear WhatsApp — Cel-Car Angente</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            background: #0a0a1a;
            color: #fff;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            margin: 0;
            text-align: center;
        }
        .card {
            background: rgba(255, 255, 255, 0.08);
            padding: 30px;
            border-radius: 20px;
            border: 1px solid rgba(255, 255, 255, 0.15);
            max-width: 400px;
        }
        h1 { color: #25d366; font-size: 24px; margin-bottom: 8px; }
        p { color: #ccc; font-size: 14px; line-height: 1.5; }
        .qr-box {
            background: #fff;
            padding: 16px;
            border-radius: 12px;
            display: inline-block;
            margin: 20px 0;
        }
        .qr-box img { display: block; width: 280px; height: 280px; }
        .instructions {
            text-align: left;
            background: rgba(0,0,0,0.3);
            padding: 14px 18px;
            border-radius: 10px;
            font-size: 13px;
        }
        ol { margin: 0; padding-left: 20px; }
        li { margin-bottom: 6px; }
    </style>
</head>
<body>
    <div class="card">
        <h1>Conectar Cel-Car no WhatsApp</h1>
        <p>Escaneie o QR Code abaixo com o celular da oficina:</p>
        <div class="qr-box">
            <img src="${qrBase64}" alt="QR Code WhatsApp">
        </div>
        <div class="instructions">
            <ol>
                <li>Abra o <strong>WhatsApp</strong> no celular</li>
                <li>Toque nos <strong>três pontinhos</strong> (ou Configurações no iPhone)</li>
                <li>Selecione <strong>Aparelhos conectados</strong></li>
                <li>Toque em <strong>Conectar um aparelho</strong> e aponte para a tela</li>
            </ol>
        </div>
    </div>
</body>
</html>`;
    fs.writeFileSync(QR_HTML_PATH, html, 'utf-8');
}

function salvarConectadoHtml() {
    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <title>WhatsApp Conectado! — Cel-Car Angente</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            background: #0a0a1a;
            color: #fff;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            margin: 0;
            text-align: center;
        }
        .card {
            background: rgba(255, 255, 255, 0.08);
            padding: 40px;
            border-radius: 20px;
            border: 1px solid #25d366;
            max-width: 420px;
        }
        h1 { color: #25d366; font-size: 26px; }
        p { color: #ddd; font-size: 15px; line-height: 1.6; }
    </style>
</head>
<body>
    <div class="card">
        <h1>✅ WhatsApp Conectado!</h1>
        <p>O Angente da <strong>Cel-Car Veículo</strong> já está ativo no seu WhatsApp!</p>
        <p>Agora qualquer mensagem recebida será respondida automaticamente com preços, prazos e informações da oficina. 🚗🔧</p>
    </div>
</body>
</html>`;
    fs.writeFileSync(QR_HTML_PATH, html, 'utf-8');
}

async function connectToWhatsApp() {
    const authDir = path.resolve(__dirname, 'auth_info_baileys');
    const { state, saveCreds } = await useMultiFileAuthState(authDir);

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'warn' }),
        syncFullHistory: false,
        browser: ['Cel-Car Oficina', 'Desktop', '1.0.0']
    });

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log('\n[QR_CODE_GERADO] Novo QR code gerado!');
            const dataUrl = await QRCode.toDataURL(qr, { margin: 2, scale: 8 });
            latestQRDataUrl = dataUrl;
            isConnected = false;
            salvarQRHtml(dataUrl);
            console.log('📱 Acesse o QR code em: http://localhost:8787/qr.html\n');
        }

        if (connection === 'close') {
            isConnected = false;
            const shouldReconnect = (lastDisconnect?.error)?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('Conexão fechada. Tentando reconectar...', shouldReconnect);
            if (shouldReconnect) {
                setTimeout(connectToWhatsApp, 3000);
            }
        } else if (connection === 'open') {
            isConnected = true;
            latestQRDataUrl = null;
            console.log('\n=============================================');
            console.log('🎉 SUCESSO! Angente da Cel-Car conectado no WhatsApp!');
            console.log('Conta conectada:', sock.user?.id);
            console.log('=============================================\n');
            salvarConectadoHtml();
        }
    });

    sock.ev.on('creds.update', saveCreds);

    const processedMessages = new Set();

    sock.ev.on('messages.upsert', async (m) => {
        // Apenas mensagens novas recebidas em tempo real
        if (m.type !== 'notify') return;

        for (const msg of m.messages) {
            if (!msg || !msg.message) continue;

            // Se a mensagem foi enviada pelo próprio dono da conta conectada, ignora
            if (msg.key.fromMe) {
                continue;
            }

            const remoteJid = msg.key.remoteJid || '';

            // Ignora grupos e status de broadcast
            if (remoteJid.includes('@broadcast') || remoteJid.includes('@g.us')) {
                continue;
            }

            // Evita duplicidade
            const msgId = msg.key.id;
            if (processedMessages.has(msgId)) continue;
            processedMessages.add(msgId);

            if (processedMessages.size > 1000) {
                const first = processedMessages.values().next().value;
                processedMessages.delete(first);
            }

            // Extrai o texto da mensagem (compatível com todos os formatos e mensagens temporárias)
            const text = extractText(msg);

            if (!text || text.trim() === "") continue;

            console.log(`\n📩 Nova mensagem de CLIENTE [${remoteJid}]: "${text}"`);

            const resposta = getResponse(text);

            try {
                // Simula digitação curta
                await sock.sendPresenceUpdate('composing', remoteJid);
                await new Promise(r => setTimeout(r, 1500));
                await sock.sendPresenceUpdate('paused', remoteJid);

                // Envia a resposta para o cliente
                await sock.sendMessage(remoteJid, { text: resposta });
                console.log(`✅ Resposta enviada com sucesso para [${remoteJid}]:`);
                console.log(`   "${resposta.split('\n')[0]}..."\n`);
            } catch (err) {
                console.error(`❌ Erro ao enviar para [${remoteJid}]:`, err);
            }
        }
    });
}

connectToWhatsApp().catch(err => console.error('Erro no bot:', err));
