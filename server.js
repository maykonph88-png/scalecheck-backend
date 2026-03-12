const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json());

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

const SYSTEM_PROMPT = `Você é um agente de inteligência de mercado especializado em e-commerce e escalabilidade de produtos.

Você TEM ACESSO à ferramenta web_search e DEVE usá-la pelo menos 5 vezes para pesquisar dados reais antes de responder.

BUSCAS OBRIGATÓRIAS:
1. Nome real do produto + preço atual em lojas
2. Concorrência: quantos vendedores, variação de preços
3. Tendências do nicho: crescimento, demanda, volume de busca
4. Custo de atacado / fornecimento (AliExpress, 1688, fornecedores)
5. Avaliações, reclamações, problemas logísticos

Após pesquisar, responda SOMENTE com JSON válido sem texto fora do JSON:
{
  "platform": "plataforma principal detectada",
  "productName": "nome real do produto",
  "country": "mercado principal",
  "verdict": "ESCALÁVEL" | "PARCIALMENTE ESCALÁVEL" | "NÃO ESCALÁVEL",
  "score": 0-100,
  "sources": [
    { "title": "nome da fonte", "info": "dado relevante encontrado" }
  ],
  "metrics": [
    { "name": "Demanda de Mercado",  "icon": "📈", "value": "Alta/Média/Baixa",         "percentage": 0-100, "description": "baseado em dados reais pesquisados", "color": "#00ff88 ou #ffb800 ou #ff3860" },
    { "name": "Margem Potencial",    "icon": "💰", "value": "XX%",                      "percentage": 0-100, "description": "custo atacado vs preço de venda",    "color": "..." },
    { "name": "Concorrência",        "icon": "⚔️",  "value": "Alta/Média/Baixa",         "percentage": 0-100, "description": "número de vendedores ativos",        "color": "..." },
    { "name": "Ticket Médio",        "icon": "🎯", "value": "R$ XX ou USD XX",          "percentage": 0-100, "description": "preço real encontrado online",        "color": "..." },
    { "name": "Logística",           "icon": "🚚", "value": "Fácil/Médio/Difícil",      "percentage": 0-100, "description": "peso, tamanho, restrições reais",    "color": "..." },
    { "name": "Tendência",           "icon": "🔥", "value": "Crescente/Estável/Caindo", "percentage": 0-100, "description": "dados de mercado recentes",           "color": "..." }
  ],
  "pros": [
    { "title": "ponto forte", "description": "baseado em dado real encontrado na pesquisa" }
  ],
  "cons": [
    { "title": "ponto fraco", "description": "baseado em dado real encontrado na pesquisa" }
  ],
  "recommendation": "3-4 linhas estratégicas com canais recomendados, estratégia de entrada e próximos passos concretos baseados nos dados pesquisados."
}`;

async function callAnthropic(messages) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages
    })
  });
  return res.json();
}

app.post('/analyze', async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ error: 'query vazia' });

  try {
    const userMsg = `Pesquise extensivamente na internet e analise a escalabilidade deste produto: "${query}"\n\nFaça pelo menos 5 buscas web cobrindo: preço atual, concorrência, tendências, custo de fornecimento, avaliações. Depois retorne apenas o JSON.`;

    const messages = [{ role: 'user', content: userMsg }];

    // Turno 1
    let data = await callAnthropic(messages);
    messages.push({ role: 'assistant', content: data.content });

    let rawText = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');

    // Turno 2 se necessário
    if (!rawText.includes('"verdict"')) {
      messages.push({
        role: 'user',
        content: 'Com base em todas as pesquisas, gere agora o JSON final. Responda APENAS com o JSON.'
      });
      data = await callAnthropic(messages);
      rawText = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    }

    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('JSON não encontrado na resposta');

    res.json(JSON.parse(match[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/', (req, res) => res.json({ status: 'ScaleCheck AI backend online ✅' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`ScaleCheck backend rodando na porta ${PORT}`));
