require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const crypto = require('node:crypto');

const PRECO_INGRESSO = 20;
const app = express();
app.use(cors());
app.use(express.json());

const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10000
});

const gerarNumeroPedido = () => `CINE${crypto.randomInt(1000, 10000)}`;

app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Verificação da conexão PostgreSQL falhou:', err);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

db.query('SELECT 1')
  .then(() => console.log('Conexão com o Neon (PostgreSQL) estabelecida com sucesso!'))
  .catch((err) => {
    console.error('Erro de conexão no PostgreSQL:', err.message);
    console.error('Verifique DATABASE_URL no arquivo .env ou nas variáveis do ambiente.');
  });

app.get('/filmes', async (req, res) => {
  const query = `
    SELECT
      f.id,
      f.titulo,
      f.capa_url,
      f.estreia,
      s.id AS sessao_id,
      s.sala_id,
      sa.nome AS sala_nome,
      s.dia,
      s.horario_inicio
    FROM filmes f
    LEFT JOIN sessoes s ON s.id = (
      SELECT id FROM sessoes WHERE filme_id = f.id ORDER BY dia ASC, horario_inicio ASC LIMIT 1
    )
    LEFT JOIN salas sa ON sa.id = s.sala_id
    ORDER BY f.id;
  `;

  try {
    const { rows } = await db.query(query);
    res.json(rows);
  } catch (err) {
    console.error('Erro ao listar filmes:', err);
    res.status(500).json({ error: 'Erro ao listar filmes.' });
  }
});

app.get('/sessoes/:id', async (req, res) => {
  const query = `
    SELECT
      s.id AS sessao_id,
      s.filme_id,
      s.sala_id,
      sa.nome AS sala_nome,
      s.dia,
      s.horario_inicio
    FROM sessoes s
    JOIN salas sa ON sa.id = s.sala_id
    WHERE s.id = $1
  `;

  try {
    const { rows } = await db.query(query, [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Sessão não encontrada.' });
    res.json(rows[0]);
  } catch (err) {
    console.error('Erro ao buscar sessão:', err);
    res.status(500).json({ error: 'Erro ao buscar sessão.' });
  }
});

app.get('/filmes/:id/sessao', async (req, res) => {
  const query = `
    SELECT
      s.id AS sessao_id,
      s.filme_id,
      f.titulo AS filme_titulo,
      TO_CHAR(f.estreia, 'YYYY-MM-DD') AS data_estreia,
      s.sala_id,
      sa.nome AS sala_nome,
      s.dia,
      s.horario_inicio
    FROM sessoes s
    JOIN salas sa ON sa.id = s.sala_id
    JOIN filmes f ON f.id = s.filme_id
    WHERE s.filme_id = $1
    ORDER BY s.dia ASC, s.horario_inicio ASC
    LIMIT 1;
  `;

  try {
    const { rows } = await db.query(query, [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Sessão não encontrada para este filme.' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('Erro ao buscar sessão do filme:', err);
    res.status(500).json({ error: 'Erro ao buscar sessão do filme.' });
  }
});

app.get('/assentos/sala/:id', async (req, res) => {
  const { sessao_id } = req.query;
  const query = `
    SELECT
      a.id, a.fileira, a.numero,
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM ingressos i
          WHERE i.assento_id = a.id
            AND i.sessao_id = $1
            AND i.agenda >= CURRENT_TIMESTAMP
        ) THEN 'ocupado'
        ELSE 'disponivel'
      END AS status_visual
    FROM assentos a
    WHERE a.sala_id = $2
    ORDER BY a.fileira DESC, a.numero ASC;
  `;

  try {
    const { rows } = await db.query(query, [sessao_id, req.params.id]);
    res.json(rows);
  } catch (err) {
    console.error('Erro ao buscar assentos:', err);
    res.status(500).json({ error: 'Erro ao buscar assentos.' });
  }
});

app.post('/reservar', async (req, res) => {
  const {
    nome,
    email,
    meio_pagamento,
    dados_pagamento,
    dia_agendamento,
    sessao_id,
    sala_id,
    assento_ids
  } = req.body;

  if (!nome || !email || !meio_pagamento || !dia_agendamento || !sessao_id || !sala_id ||
      !Array.isArray(assento_ids) || assento_ids.length === 0) {
    return res.status(400).json({
      error: 'Preencha todos os campos e selecione pelo menos um assento.'
    });
  }

  const meioPagamentoLower = String(meio_pagamento).trim().toLowerCase();
  const meioPagamentoEscolhido = meioPagamentoLower === 'pix'
    ? 'pix'
    : ['cartão', 'cartao', 'card'].includes(meioPagamentoLower)
      ? 'cartao'
      : null;

  if (!meioPagamentoEscolhido) {
    return res.status(400).json({ error: 'Selecione Pix ou cartão como meio de pagamento.' });
  }

  const dadosPagamentoInformados = String(dados_pagamento || '').trim();
  const dadosPagamentoValor = meioPagamentoEscolhido === 'pix'
    ? dadosPagamentoInformados
    : `****${dadosPagamentoInformados}`;

  if (
    (meioPagamentoEscolhido === 'pix' && !dadosPagamentoInformados) ||
    (meioPagamentoEscolhido === 'cartao' && !/^\d{4}$/.test(dadosPagamentoInformados))
  ) {
    return res.status(400).json({
      error: 'Informe o código Pix ou somente os quatro últimos dígitos do cartão.'
    });
  }

  const agendamentoMatch = /^(\d{4}-\d{2}-\d{2})T(10|12|14|16|18|20):00:00$/.exec(dia_agendamento);
  if (!agendamentoMatch) {
    return res.status(400).json({
      error: 'Selecione uma data e um horário disponíveis: 10h, 12h, 14h, 16h, 18h ou 20h.'
    });
  }

  const dataSelecionada = new Date(`${agendamentoMatch[1]}T00:00:00Z`);
  if (Number.isNaN(dataSelecionada.getTime()) ||
      dataSelecionada.toISOString().slice(0, 10) !== agendamentoMatch[1]) {
    return res.status(400).json({ error: 'A data de agendamento não é válida.' });
  }

  let client;
  let transactionStarted = false;
  try {
    const scheduleResult = await db.query(
      `SELECT TO_CHAR(f.estreia, 'YYYY-MM-DD') AS data_estreia, s.sala_id
       FROM sessoes s
       JOIN filmes f ON f.id = s.filme_id
       WHERE s.id = $1`,
      [sessao_id]
    );

    if (scheduleResult.rows.length === 0 ||
        Number(scheduleResult.rows[0].sala_id) !== Number(sala_id)) {
      return res.status(400).json({ error: 'Sessão inválida para este agendamento.' });
    }

    const dataEstreia = scheduleResult.rows[0].data_estreia;
    if (!dataEstreia) {
      return res.status(400).json({ error: 'A data de estreia deste filme não está cadastrada.' });
    }

    const primeiroDia = new Date(`${dataEstreia}T00:00:00Z`);
    const ultimoDia = new Date(`${dataEstreia}T00:00:00Z`);
    primeiroDia.setUTCDate(primeiroDia.getUTCDate() + 1);
    ultimoDia.setUTCDate(ultimoDia.getUTCDate() + 31);
    const dataMinima = primeiroDia.toISOString().slice(0, 10);
    const dataMaxima = ultimoDia.toISOString().slice(0, 10);

    if (agendamentoMatch[1] < dataMinima || agendamentoMatch[1] > dataMaxima) {
      return res.status(400).json({
        error: `Escolha uma data entre ${dataMinima} e ${dataMaxima}, considerando a estreia do filme.`
      });
    }

    const agendamentoParaBanco = `${agendamentoMatch[1]} ${agendamentoMatch[2]}:00:00`;
    client = await db.connect();
    await client.query('BEGIN');
    transactionStarted = true;

    const findResult = await client.query(
      'SELECT id_cliente FROM registro_clientes WHERE email = $1 LIMIT 1',
      [email]
    );

    const numeroPedido = gerarNumeroPedido();
    const statusPagamento = meioPagamentoEscolhido === 'pix'
      ? 'Aprovado'
      : 'Aguardando aprovação';
    let clienteId;

    if (findResult.rows.length > 0) {
      clienteId = findResult.rows[0].id_cliente;
      await client.query(
        `UPDATE registro_clientes
         SET nome = $1, email = $2, meio_pagamento = $3, dados_pagamento = $4,
             codigo_s = $5, pedido = $6, dia_agendamento = $7
         WHERE id_cliente = $8`,
        [
          nome,
          email,
          meioPagamentoEscolhido,
          dadosPagamentoValor,
          '--',
          numeroPedido,
          agendamentoParaBanco,
          clienteId
        ]
      );
    } else {
      const clienteResult = await client.query(
        `INSERT INTO registro_clientes
         (nome, email, meio_pagamento, dados_pagamento, codigo_s, pedido, dia_agendamento)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id_cliente`,
        [
          nome,
          email,
          meioPagamentoEscolhido,
          dadosPagamentoValor,
          '--',
          numeroPedido,
          agendamentoParaBanco
        ]
      );
      clienteId = clienteResult.rows[0].id_cliente;
    }

    const occupiedResult = await client.query(
      `SELECT i.assento_id
       FROM ingressos i
       WHERE i.sessao_id = $1
         AND i.assento_id = ANY($2::integer[])
         AND i.agenda >= CURRENT_TIMESTAMP`,
      [sessao_id, assento_ids]
    );

    if (occupiedResult.rows.length > 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({
        error: 'Um ou mais assentos já estão ocupados. Atualize a página e escolha outros assentos.'
      });
    }

    const ingressosValues = [];
    const ingressosParams = [];
    assento_ids.forEach((assentoId, index) => {
      const offset = index * 7;
      ingressosParams.push(
        sessao_id,
        assentoId,
        clienteId,
        new Date(),
        statusPagamento,
        clienteId,
        agendamentoParaBanco
      );
      ingressosValues.push(
        `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, ` +
        `$${offset + 5}, $${offset + 6}, $${offset + 7})`
      );
    });

    await client.query(
      `INSERT INTO ingressos
       (sessao_id, assento_id, usuario_id, data_compra, status, id_cliente, agenda)
       VALUES ${ingressosValues.join(', ')}`,
      ingressosParams
    );

    await client.query('COMMIT');
    transactionStarted = false;
    res.json({
      message: 'Reserva realizada com sucesso!',
      clienteId,
      assentos: assento_ids,
      codigo_pedido: numeroPedido,
      valor_total: assento_ids.length * PRECO_INGRESSO
    });
  } catch (err) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        console.error('Erro ao desfazer reserva:', rollbackErr);
      }
    }
    console.error('Erro ao realizar reserva:', err);
    res.status(500).json({ error: 'Erro ao realizar reserva.' });
  } finally {
    if (client) client.release();
  }
});

app.get('/meus-pedidos', async (req, res) => {
  const { email } = req.query;

  if (!email) {
    return res.status(400).json({ error: 'Informe o email para buscar seus pedidos.' });
  }

  const queryPedidos = `
    SELECT
      i.id AS ingresso_id,
      f.titulo AS filme_titulo,
      f.capa_url AS imagem,
      f.trailer_url AS trailer,
      f.categoria AS categoria,
      f.estreia AS data_filme,
      c.id_cliente AS cod,
      c.nome AS nome,
      c.pedido AS pedido,
      TO_CHAR(i.agenda, 'YYYY-MM-DD HH24:MI') AS dia_agendamento,
      i.data_compra AS data_compra,
      (
        SELECT COUNT(*) * ${PRECO_INGRESSO}
        FROM ingressos total
        WHERE total.id_cliente = i.id_cliente
          AND total.data_compra = i.data_compra
      ) AS valor_total,
      a.sala_id AS sala,
      a.fileira AS fileira,
      a.numero AS numero_assento,
      i.status AS status_pagamento
    FROM ingressos i
    JOIN sessoes s ON i.sessao_id = s.id
    JOIN filmes f ON s.filme_id = f.id
    JOIN assentos a ON i.assento_id = a.id
    JOIN registro_clientes c ON i.id_cliente = c.id_cliente
    WHERE c.email = $1
    ORDER BY i.data_compra DESC;
  `;

  try {
    const { rows } = await db.query(queryPedidos, [email]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Nenhum pedido encontrado para este email.' });
    }
    res.json(rows);
  } catch (err) {
    console.error('Erro ao buscar pedidos:', err);
    res.status(500).json({ error: 'Erro ao buscar pedidos.' });
  }
});

module.exports = app;

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Servidor rodando em http://localhost:${port}`);
  });
}
