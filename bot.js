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

// Caminho do HTML do QR code para abrir no navegador local
const QR_HTML_PATH = path.resolve(__dirname, '..', 'qr.html');
const CHAT_STATES_PATH = path.resolve(__dirname, 'chat_states.json');

// =========================================================================
// CONTROLE PESSOAL vs OFICINA
// =========================================================================
// 1) Coloque aqui números de família, amigos e conhecidos que o robô NUNCA
//    deve responder (use DDI + DDD + número, só dígitos, ex: '5521999998888').
const CONTATOS_IGNORADOS = [
    // '5521999998888',
    // '5521988887777',
];

// 2) Quantas horas o robô fica pausado automaticamente depois que VOCÊ
//    responde na conversa ou depois que a pessoa escolhe "assunto pessoal".
const HORAS_PAUSA_MANUAL = 24;
const MS_PAUSA_MANUAL = HORAS_PAUSA_MANUAL * 60 * 60 * 1000;
const MS_PAUSA_PERMANENTE = 365 * 24 * 60 * 60 * 1000;

const CONFIG = {
    nome: "Célio",
    oficina: "Cel-Car Veículo",
    profissao: "Funilaria e Pintura Automotiva",
    email: "celio_e_v@hotmail.com",
    telefone: "+55 (21) 97708-6841",
    disponibilidade: "Segunda a sexta, das 08:30 às 17:30. Sábado e domingo não abrimos.",
    localizacao: "Rua José dos Reis, 2047 — Inhaúma, Rio de Janeiro - RJ | CEP: 20760-245"
};

const MENSAGEM_TRIAGEM =
    `Olá! 👋 Aqui é o assistente automático da *Cel-Car Veículo*.\n\n` +
    `Para eu não atrapalhar se for assunto particular, me diga rapidinho:\n\n` +
    `*1* — Serviços ou orçamento da oficina 🚗\n` +
    `*2* — Assunto pessoal / falar direto com o Célio 👤`;

const MENSAGEM_RESUMO_OFICINA =
    `Olá! 👋 Sou o Angente virtual da *Cel-Car Veículo* (Oficina do Célio) 🚗🔧\n\n` +
    `Posso te ajudar com:\n\n` +
    `✨ *Polimento em geral:* R$ 250,00 a R$ 450,00 (1 dia útil)\n` +
    `🎨 *Pintura de peça:* R$ 250,00 a R$ 500,00 (1 a 3 dias úteis)\n` +
    `🚗 *Banho de pintura completo:* R$ 2.500,00 a R$ 4.500,00 (10 a 15 dias úteis)\n` +
    `🔩 *Troca de peças e funilaria:* sob avaliação\n` +
    `📍 *Endereço:* Rua José dos Reis, 2047 — Inhaúma, RJ\n` +
    `💳 *Pagamento:* PIX ou Cartão\n\n` +
    `Qual serviço você precisa? Ou se preferir, mande uma foto do seu carro aqui que o Célio já avalia pra você! 📸`;

const RESPOSTAS_OFICINA = [
    {
        gatilhos: ["polimento", "polir", "cristalizado", "cristalizacao", "cristalização", "espelhamento"],
        resposta: `Fazemos! Polimento comum e cristalizado ✨\n\n💰 Valores para cada tipo: de R$ 250,00 a R$ 450,00 reais\n⏰ Prazo: pronto em 1 dia útil!\n💳 Pagamento no PIX ou Cartão (débito/crédito)\n\nSe quiser agendar ou tirar dúvidas, pode mandar aqui! 🚗`
    },
    {
        gatilhos: ["banho de pintura", "banho de tinta", "banho", "carro todo", "carro inteiro", "pintura completa", "pintura geral"],
        resposta: `🚗 Banho de pintura completo na Cel-Car:\n\n💰 Valor: de R$ 2.500,00 a R$ 4.500,00\n⏰ Prazo: de 10 a 15 dias úteis\n💳 Pagamento: PIX ou Cartão!\n\nSeu carro sai novinho de fábrica! Manda uma foto do veículo aqui pra gente avaliar! 📸`
    },
    {
        gatilhos: ["peça", "peca", "peças", "pecas", "troca de peça", "troca de peca", "trocar peça", "troca peca", "parachoque", "para-choque", "capô", "capo", "paralama", "para-lama", "porta do carro", "troca de porta", "trocar porta", "retrovisor", "lataria"],
        resposta: `🔩 Peças e substituição na Cel-Car:\n\n✅ Fazemos a troca e alinhamento de peças danificadas\n🎨 Pintura de cada peça: de R$ 250,00 a R$ 500,00 reais (fica pronto em 1 a 3 dias úteis!)\n\n💳 Aceitamos PIX e Cartão!\nPode mandar fotos da peça ou do carro aqui! 📸`
    },
    {
        gatilhos: ["pintura", "pintar", "tinta", "retoque"],
        resposta: `🎨 Pintura automotiva na Cel-Car:\n\n🔹 Pintura de cada peça: R$ 250,00 a R$ 500,00 reais (1 a 3 dias úteis)\n🔹 Banho de pintura completo: R$ 2.500,00 a R$ 4.500,00 (10 a 15 dias úteis)\n\n✅ Tinta original e acabamento perfeito\n💳 Aceitamos PIX e Cartão!\nManda fotos do que precisa ser pintado! 📸`
    },
    {
        gatilhos: ["funilaria", "amassado", "amassou", "batida", "bateu", "colisão", "colisao", "acidente", "acidentado", "lanternagem", "desamassar"],
        resposta: `🔨 Funilaria completa na Cel-Car:\n\n✅ Reparo de amassados e batidas\n✅ Troca e alinhamento de peças\n✅ Desamassar sem danificar a pintura\n✅ Recuperação pós-acidente\n💳 Aceitamos PIX e Cartão!\n\nManda uma foto do amassado aqui que o Célio avalia pra você! 📸`
    },
    {
        gatilhos: ["risco", "riscos", "arranhão", "arranhao", "arranhões", "arranhoes", "arranhou", "riscou", "raspou"],
        resposta: `😱 Riscos e arranhões? A gente resolve!\n\n✅ Polimento pra riscos leves (R$ 250 a R$ 450)\n✅ Retoque ou pintura de peça pra riscos profundos (R$ 250 a R$ 500)\n\n💳 Aceitamos PIX e Cartão!\nManda uma foto do risco aqui! 📸`
    },
    {
        gatilhos: ["preço", "preco", "preços", "precos", "valor", "valores", "custo", "orçamento", "orcamento", "quanto custa", "tabela"],
        resposta: `💰 Tabela de valores da Cel-Car:\n\n✨ Polimento comum/cristalizado: R$ 250,00 a R$ 450,00\n🎨 Pintura de cada peça: R$ 250,00 a R$ 500,00\n🚗 Banho de pintura (geral): R$ 2.500,00 a R$ 4.500,00\n🔩 Troca de peças: sob avaliação\n\n💳 Formas de pagamento: PIX ou Cartão!\nManda foto do carro pra gente confirmar o orçamento certinho! 📸`
    },
    {
        gatilhos: ["pagamento", "pagar", "pix", "cartão", "cartao", "parcela", "parcelar", "parcelamento", "débito", "debito", "crédito", "credito"],
        resposta: `💳 Formas de pagamento da Cel-Car:\n\n✅ PIX\n✅ Cartão de crédito\n✅ Cartão de débito\n✅ Dinheiro\n\nConsulte condições de parcelamento aqui com a gente!`
    },
    {
        gatilhos: ["prazo", "quanto tempo", "quantos dias", "demora", "tempo de entrega", "fica pronto"],
        resposta: `⏰ Prazos da Cel-Car:\n\n🔹 Polimento em geral: 1 dia útil\n🔹 Pintura por peça: 1 a 3 dias úteis\n🔹 Funilaria + pintura: 3 a 5 dias úteis\n🔹 Banho de pintura completo: 10 a 15 dias úteis`
    },
    {
        gatilhos: ["onde fica", "onde e a oficina", "onde vocês ficam", "onde voces ficam", "localização", "localizacao", "endereço", "endereco", "como chegar", "cep", "inhauma", "inhaúma"],
        resposta: `📍 A Cel-Car Veículo fica na:\n\n🏠 Rua José dos Reis, 2047\n🏘️ Inhaúma — Rio de Janeiro, RJ\n📮 CEP: 20760-245`
    },
    {
        gatilhos: ["horário", "horario", "horários", "horarios", "funcionamento", "que horas abre", "que horas fecha", "abre sábado", "abre sabado", "funciona sábado", "funciona sabado", "oficina aberta"],
        resposta: `🕐 Horário de funcionamento:\n\n📅 Segunda a sexta: 08:30 às 17:30\n🚫 Sábado e domingo: Fechado\n📍 Rua José dos Reis, 2047 — Inhaúma, RJ`
    },
    {
        gatilhos: ["seguro", "seguradora", "sinistro", "franquia"],
        resposta: `🛡️ Sim! Trabalhamos com atendimento a seguradoras!\n\nManda os dados do sinistro aqui que te orientamos em todo o processo!`
    },
    {
        gatilhos: ["serviço", "serviços", "servico", "servicos", "quais serviços", "o que fazem", "voces fazem", "vocês fazem"],
        resposta: `🔧 Na Cel-Car Veículo fazemos:\n\n✨ Polimento comum e cristalizado\n🎨 Pintura por peça e banho completo\n🔩 Troca de peças danificadas\n🔨 Funilaria e recuperação de batidas\n🛡️ Retoques e reparo de riscos\n\n💳 Aceitamos PIX e Cartão!\nQual serviço seu carro precisa?`
    },
    {
        gatilhos: ["sobre a oficina", "quem sao voces", "quem são vocês", "cel car", "cel-car"],
        resposta: `Olá! Sou o Angente virtual da Cel-Car Veículo, a oficina do ${CONFIG.nome} especializada em Funilaria e Pintura Automotiva em Inhaúma - RJ! 🚗✨`
    }
];

const RESPOSTAS_CORTESIA = [
    {
        gatilhos: ["obrigado", "obrigada", "valeu", "thanks", "brigado", "brigada", "vlw", "tmj"],
        resposta: `De nada! 😊 A Cel-Car Veículo agradece seu contato. Se precisar de qualquer coisa, estamos por aqui! 🤙`
    },
    {
        gatilhos: ["tchau", "bye", "ate logo", "ate mais", "falou", "flw"],
        resposta: `Até mais! 👋 A Cel-Car Veículo agradece. Um abraço! 🚗✨`
    }
];

const GATILHOS_FALAR_COM_CELIO = [
    "assunto pessoal",
    "particular",
    "falar com o celio",
    "falar com celio",
    "falar direto com",
    "atendente",
    "humano",
    "nao e servico",
    "não é serviço"
];

const FRASES_OUTRO_ROBO = [
    "opcao invalida",
    "opção inválida",
    "atendimento automatico",
    "atendimento automático",
    "assistente virtual",
    "menu principal",
    "selecione uma das opcoes",
    "selecione uma das opções",
    "escolha uma opcao",
    "escolha uma opção",
    "digite a opcao",
    "digite a opção",
    "protocolo",
    "fora do horario de atendimento",
    "fora do horário de atendimento",
    "mensagem automatica",
    "mensagem automática"
];

function normalizarTexto(texto) {
    return (texto || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
}

function escaparRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function contemGatilho(textoNorm, gatilho) {
    const gNorm = normalizarTexto(gatilho);
    if (!gNorm) return false;
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaparRegex(gNorm)}(?:$|[^a-z0-9])`);
    return regex.test(textoNorm);
}

function buscarRespostaLista(textoNorm, lista) {
    let bestMatch = null;
    let maxScore = 0;

    for (let i = 0; i < lista.length; i++) {
        const item = lista[i];
        for (const g of item.gatilhos) {
            if (contemGatilho(textoNorm, g)) {
                const gNorm = normalizarTexto(g);
                const score = (gNorm.length * 10) + (lista.length - i);
                if (score > maxScore) {
                    maxScore = score;
                    bestMatch = item;
                }
            }
        }
    }
    return bestMatch ? bestMatch.resposta : null;
}

function extrairDigitosTelefone(jid) {
    if (!jid) return "";
    return String(jid).split("@")[0].split(":")[0].replace(/\D/g, "");
}

function ehMesmoTelefone(digitosA, digitosB) {
    if (!digitosA || !digitosB) return false;
    if (digitosA === digitosB) return true;
    // Compara ignorando DDI 55 e variação do 9º dígito (DDD + últimos 8 dígitos)
    const semPaisA = digitosA.startsWith("55") && digitosA.length >= 12 ? digitosA.slice(2) : digitosA;
    const semPaisB = digitosB.startsWith("55") && digitosB.length >= 12 ? digitosB.slice(2) : digitosB;
    if (semPaisA === semPaisB) return true;
    if (semPaisA.length >= 10 && semPaisB.length >= 10) {
        const dddA = semPaisA.slice(0, 2);
        const dddB = semPaisB.slice(0, 2);
        const finalA = semPaisA.slice(-8);
        const finalB = semPaisB.slice(-8);
        if (dddA === dddB && finalA === finalB) return true;
    }
    return false;
}

function contatoEstaIgnorado(remoteJid, altJid = "") {
    const candidatos = [extrairDigitosTelefone(remoteJid), extrairDigitosTelefone(altJid)].filter(Boolean);
    if (candidatos.length === 0) return false;
    return CONTATOS_IGNORADOS.some((numero) => {
        const numNorm = String(numero).replace(/\D/g, "");
        return candidatos.some((cand) => ehMesmoTelefone(cand, numNorm));
    });
}

function loadChatStates(filePath = CHAT_STATES_PATH) {
    try {
        if (!fs.existsSync(filePath)) return {};
        const raw = fs.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return {};
    }
}

function saveChatStates(states, filePath = CHAT_STATES_PATH) {
    try {
        const agora = Date.now();
        const LIMITE_ANTIGO = 7 * 24 * 60 * 60 * 1000;
        const limpo = {};
        for (const [jid, st] of Object.entries(states)) {
            if (!st) continue;
            const aindaPausado = st.pausedUntil && st.pausedUntil > agora;
            const recente = st.updatedAt && (agora - st.updatedAt) < LIMITE_ANTIGO;
            if (aindaPausado || recente) {
                limpo[jid] = st;
            }
        }
        fs.writeFileSync(filePath, JSON.stringify(limpo, null, 2), "utf-8");
    } catch (err) {
        console.error("⚠️ Erro ao salvar estado das conversas:", err.message);
    }
}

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

function finalizarRespostaComAntiLoop(remoteJid, estadoAnterior, novoStatus, resposta, motivo, chatStates, agora, pausaMs = 0) {
    const JANELA_LOOP_MS = 2 * 60 * 1000;
    const recentes = Array.isArray(estadoAnterior.recentReplies)
        ? estadoAnterior.recentReplies.filter((ts) => (agora - ts) < JANELA_LOOP_MS)
        : [];

    const mesmaRespostaRapida =
        resposta &&
        estadoAnterior.lastReplyText === resposta &&
        estadoAnterior.lastReplyAt &&
        (agora - estadoAnterior.lastReplyAt) < JANELA_LOOP_MS;

    if (pausaMs === 0 && (mesmaRespostaRapida || recentes.length >= 5)) {
        chatStates[remoteJid] = {
            status: "pessoal",
            pausedUntil: agora + MS_PAUSA_MANUAL,
            updatedAt: agora,
            recentReplies: [],
            lastReplyText: null,
            lastReplyAt: 0
        };
        return { resposta: null, motivo: "anti_loop_pausado" };
    }

    recentes.push(agora);
    chatStates[remoteJid] = {
        status: novoStatus,
        pausedUntil: pausaMs > 0 ? agora + pausaMs : 0,
        updatedAt: agora,
        recentReplies: recentes,
        lastReplyText: resposta,
        lastReplyAt: agora
    };
    return { resposta, motivo };
}

/**
 * Decide qual resposta o robô deve enviar (ou null para ficar em silêncio)
 * e atualiza o estado do contato (oficina, aguardando_triagem, pessoal/pausado).
 */
function processarMensagemRecebida(remoteJid, text, chatStates, agora = Date.now(), altJid = "") {
    if (contatoEstaIgnorado(remoteJid, altJid)) {
        return { resposta: null, motivo: "contato_ignorado" };
    }

    const textoNorm = normalizarTexto(text);
    const estado = chatStates[remoteJid] || { status: "novo", pausedUntil: 0, updatedAt: agora };

    // Se a conversa está pausada (Célio respondeu manualmente ou pessoa escolheu pessoal)
    if (estado.pausedUntil && estado.pausedUntil > agora) {
        return { resposta: null, motivo: "pausado" };
    }

    // Se a pausa ou sessão anterior expirou (> 24h), volta ao estado inicial
    const sessaoExpirada = estado.updatedAt && (agora - estado.updatedAt) > MS_PAUSA_MANUAL;
    if (estado.pausedUntil && estado.pausedUntil <= agora && estado.status === "pessoal") {
        estado.status = "novo";
        estado.pausedUntil = 0;
    } else if (sessaoExpirada && estado.pausedUntil <= agora) {
        estado.status = "novo";
    }

    // Detecta se quem mandou mensagem parece ser outro robô/agente automático -> silencia imediatamente
    if (FRASES_OUTRO_ROBO.some((f) => contemGatilho(textoNorm, f))) {
        chatStates[remoteJid] = {
            status: "pessoal",
            pausedUntil: agora + MS_PAUSA_MANUAL,
            updatedAt: agora
        };
        return { resposta: null, motivo: "outro_robo_detectado" };
    }

    // Pedido explícito para falar com o Célio / assunto pessoal
    if (GATILHOS_FALAR_COM_CELIO.some((g) => contemGatilho(textoNorm, g))) {
        return finalizarRespostaComAntiLoop(
            remoteJid,
            estado,
            "pessoal",
            `Combinado! 😊 Vou deixar o ${CONFIG.nome} responder pessoalmente por aqui.`,
            "encaminhado_celio",
            chatStates,
            agora,
            MS_PAUSA_MANUAL
        );
    }

    // 1) Se já citou qualquer serviço/informação da oficina, responde direto
    const respostaOficina = buscarRespostaLista(textoNorm, RESPOSTAS_OFICINA);
    if (respostaOficina) {
        return finalizarRespostaComAntiLoop(
            remoteJid,
            estado,
            "oficina",
            respostaOficina,
            "oficina_direto",
            chatStates,
            agora
        );
    }

    // 2) Se o contato está respondendo à triagem (1 = Oficina, 2 = Pessoal)
    if (estado.status === "aguardando_triagem") {
        const escolheuOficina =
            textoNorm === "1" ||
            ["oficina", "orcamento", "servico", "servicos", "carro", "veiculo", "sim"].some((g) =>
                contemGatilho(textoNorm, g)
            );

        if (escolheuOficina) {
            return finalizarRespostaComAntiLoop(
                remoteJid,
                estado,
                "oficina",
                MENSAGEM_RESUMO_OFICINA,
                "triagem_oficina",
                chatStates,
                agora
            );
        }

        const escolheuPessoal =
            textoNorm === "2" ||
            ["pessoal", "nao", "outro", "amigo", "conversa", "celio", "falar com ele", "falar com voce"].some((g) =>
                contemGatilho(textoNorm, g)
            );

        if (escolheuPessoal) {
            return finalizarRespostaComAntiLoop(
                remoteJid,
                estado,
                "pessoal",
                `Combinado! 😊 Vou deixar o ${CONFIG.nome} responder pessoalmente por aqui.`,
                "triagem_pessoal",
                chatStates,
                agora,
                MS_PAUSA_MANUAL
            );
        }

        // Pessoa ignorou o menu 1/2 e continuou falando normalmente -> silencia sem insistir
        chatStates[remoteJid] = {
            status: "pessoal",
            pausedUntil: agora + MS_PAUSA_MANUAL,
            updatedAt: agora
        };
        return { resposta: null, motivo: "triagem_ignorada_silenciado" };
    }

    // 3) Se já está em atendimento da oficina, responde cortesias (obrigado/tchau) e evita spam
    if (estado.status === "oficina") {
        const respostaCortesia = buscarRespostaLista(textoNorm, RESPOSTAS_CORTESIA);
        if (respostaCortesia) {
            return finalizarRespostaComAntiLoop(
                remoteJid,
                estado,
                "oficina",
                respostaCortesia,
                "cortesia_oficina",
                chatStates,
                agora
            );
        }
        // Em modo oficina, mensagem sem palavra-chave (ex: descrição livre do problema ou foto com texto):
        // não repete menu toda hora se já recebeu recentemente; fica em silêncio para você avaliar
        estado.updatedAt = agora;
        chatStates[remoteJid] = estado;
        return { resposta: null, motivo: "oficina_livre_aguardando_celio" };
    }

    // 4) Contato novo sem menção à oficina -> manda triagem curta apenas 1 vez
    return finalizarRespostaComAntiLoop(
        remoteJid,
        estado,
        "aguardando_triagem",
        MENSAGEM_TRIAGEM,
        "triagem_enviada",
        chatStates,
        agora
    );
}

/**
 * Registra mensagens enviadas manualmente pelo dono (Célio) para pausar ou reativar o robô na conversa.
 */
function registrarMensagemDoDono(remoteJid, text, chatStates, agora = Date.now()) {
    const textoNorm = normalizarTexto(text);

    if (textoNorm === "#ativar" || textoNorm === "#bot on") {
        delete chatStates[remoteJid];
        return "ativado";
    }

    if (textoNorm === "#pausar" || textoNorm === "#bot off") {
        chatStates[remoteJid] = {
            status: "pessoal",
            pausedUntil: agora + MS_PAUSA_PERMANENTE,
            updatedAt: agora
        };
        return "pausado_permanente";
    }

    chatStates[remoteJid] = {
        status: "pessoal",
        pausedUntil: agora + MS_PAUSA_MANUAL,
        updatedAt: agora
    };
    return "pausado_manual";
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
    const botSentIds = new Set();
    const pendingBotReplies = new Map();
    const chatStates = loadChatStates();

    sock.ev.on('messages.upsert', async (m) => {
        // Apenas mensagens novas recebidas em tempo real
        if (m.type !== 'notify') return;

        for (const msg of m.messages) {
            if (!msg || !msg.message) continue;

            const remoteJid = msg.key.remoteJid || '';

            // Ignora grupos, canais e status de broadcast
            if (
                !remoteJid ||
                remoteJid.includes('@broadcast') ||
                remoteJid.includes('@g.us') ||
                remoteJid.includes('@newsletter')
            ) {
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

            // Mensagem enviada pelo próprio dono da conta conectada
            if (msg.key.fromMe) {
                if (botSentIds.has(msgId)) continue;
                const pendente = pendingBotReplies.get(remoteJid);
                if (pendente && pendente.text === text && (Date.now() - pendente.at) < 15000) {
                    pendingBotReplies.delete(remoteJid);
                    continue;
                }

                const acao = registrarMensagemDoDono(remoteJid, text, chatStates);
                saveChatStates(chatStates);
                if (acao === 'ativado') {
                    console.log(`▶️ Robô reativado manualmente para [${remoteJid}].`);
                } else if (acao === 'pausado_permanente') {
                    console.log(`⏸️ Robô pausado manualmente (até #ativar) para [${remoteJid}].`);
                } else {
                    console.log(`⏸️ Você respondeu [${remoteJid}] — robô pausado por ${HORAS_PAUSA_MANUAL}h.`);
                }
                continue;
            }

            if (!text || text.trim() === "") continue;

            console.log(`\n📩 Nova mensagem de [${remoteJid}]: "${text}"`);

            const altJid = msg.key.remoteJidAlt || '';
            const { resposta, motivo } = processarMensagemRecebida(remoteJid, text, chatStates, Date.now(), altJid);

            if (motivo !== 'contato_ignorado' && motivo !== 'pausado') {
                saveChatStates(chatStates);
            }

            if (!resposta) {
                console.log(`🔇 Sem resposta automática para [${remoteJid}] (motivo: ${motivo}).`);
                continue;
            }

            try {
                // Simula digitação curta
                await sock.sendPresenceUpdate('composing', remoteJid);
                await new Promise(r => setTimeout(r, 1500));
                await sock.sendPresenceUpdate('paused', remoteJid);

                // Marca envio antes para evitar que o eco do próprio robô dispare pausa automática
                pendingBotReplies.set(remoteJid, { text: resposta, at: Date.now() });
                const sent = await sock.sendMessage(remoteJid, { text: resposta });
                if (sent?.key?.id) {
                    botSentIds.add(sent.key.id);
                    if (botSentIds.size > 1000) {
                        const firstId = botSentIds.values().next().value;
                        botSentIds.delete(firstId);
                    }
                }
                console.log(`✅ Resposta enviada para [${remoteJid}] (${motivo}):`);
                console.log(`   "${resposta.split('\n')[0]}..."\n`);
            } catch (err) {
                pendingBotReplies.delete(remoteJid);
                console.error(`❌ Erro ao enviar para [${remoteJid}]:`, err);
            }
        }
    });
}

if (require.main === module) {
    server.listen(PORT, () => {
        console.log(`🌐 Servidor Web da Cel-Car rodando na porta ${PORT}`);
    });
    connectToWhatsApp().catch(err => console.error('Erro no bot:', err));
}

module.exports = {
    processarMensagemRecebida,
    registrarMensagemDoDono,
    contatoEstaIgnorado,
    contemGatilho,
    normalizarTexto,
    ehMesmoTelefone
};
