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

const parsePositiveInteger = (value) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

const parseDateOnly = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.toISOString().slice(0, 10) === value ? value : null;
};

const addDaysToDate = (date, days) => {
  const [year, month, day] = date.split('-').map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + days));
  return result.toISOString().slice(0, 10);
};

const validarNomeCompleto = (nome) => {
  const partes = nome
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  return partes.length >= 2 &&
    partes.every((parte) => /^[A-Za-z]{2,}$/.test(parte));
};

const detectarBandeiraCartao = (numero) => {
  const digits = numero.replace(/\D/g, '');
  if (/^4\d{12}(\d{3})?(\d{3})?$/.test(digits) && [13, 16, 19].includes(digits.length)) return 'Visa';
  const prefixoMastercard = Number(digits.slice(0, 4));
  if ((/^5[1-5]\d{14}$/.test(digits)) ||
      (digits.length === 16 && prefixoMastercard >= 2221 && prefixoMastercard <= 2720)) return 'Mastercard';
  if (/^3[47]\d{13}$/.test(digits)) return 'American Express';
  if (/^(6011|65|64[4-9]|622)/.test(digits) && digits.length >= 16 && digits.length <= 19) return 'Discover';
  if (/^((?:4011|401178|401179|431274|438935|451416|457393|457631|457632|504175|5067|509|627780|636297|636368|650|6516|6550))/.test(digits)) return 'Elo';
  return null;
};

const validarCartaoLuhn = (numero) => {
  const digits = numero.replace(/\D/g, '');
  if (!/^\d+$/.test(digits)) return false;
  let soma = 0;
  let dobro = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let valor = Number(digits[index]);
    if (dobro) {
      valor *= 2;
      if (valor > 9) valor -= 9;
    }
    soma += valor;
    dobro = !dobro;
  }
  return soma % 10 === 0;
};

const ajustarDataEstreia = (dataEstreia, hoje) => {
  if (!dataEstreia) return null;
  return hoje > dataEstreia ? hoje : dataEstreia;
};

const validarJanelaAgendamento = (diaAgendamento, dataEstreia, hoje, verificarExpiracao = true) => {
  if (!dataEstreia) {
    return { status: 400, message: 'A data de estreia deste filme não está cadastrada.' };
  }

  const estreiaEfetiva = ajustarDataEstreia(dataEstreia, hoje);
  const ultimoDia = addDaysToDate(estreiaEfetiva, 20);
  if ((verificarExpiracao && hoje > ultimoDia) || diaAgendamento > ultimoDia) {
    return { status: 410, message: 'Data de estreia esgotada.' };
  }
  if (diaAgendamento < estreiaEfetiva) {
    return {
      status: 400,
      message: `Escolha uma data entre ${estreiaEfetiva} e ${ultimoDia}.`
    };
  }
  return null;
};

const gerarSenhaDeReserva = () => {
  const salt = crypto.randomBytes(16).toString('hex');
  const password = crypto.randomBytes(32);
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
};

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
      f.categoria,
      f.capa_url,
      COALESCE(f.preco, ${PRECO_INGRESSO}) AS preco,
      CASE
        WHEN f.estreia::date < CURRENT_DATE THEN CURRENT_DATE
        ELSE f.estreia::date
      END AS estreia,
      s.id AS sessao_id,
      s.sala_id,
      sa.nome AS sala_nome,
      s.dia,
      s.horario_inicio,
      s.dia + s.horario_inicio > CURRENT_TIMESTAMP AS sessao_disponivel
    FROM filmes f
    LEFT JOIN sessoes s ON s.id = (
      SELECT id FROM sessoes
      WHERE filme_id = f.id
      ORDER BY
        CASE WHEN dia + horario_inicio > CURRENT_TIMESTAMP THEN 0 ELSE 1 END,
        CASE WHEN dia + horario_inicio > CURRENT_TIMESTAMP THEN dia + horario_inicio END ASC,
        CASE WHEN dia + horario_inicio <= CURRENT_TIMESTAMP THEN dia + horario_inicio END DESC,
        id ASC
      LIMIT 1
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
  const sessaoId = parsePositiveInteger(req.params.id);
  if (!sessaoId) return res.status(400).json({ error: 'Identificador de sessão inválido.' });

  const query = `
    SELECT
      s.id AS sessao_id,
      s.filme_id,
      s.sala_id,
      sa.nome AS sala_nome,
      TO_CHAR(s.dia, 'YYYY-MM-DD') AS dia,
      TO_CHAR(s.horario_inicio, 'HH24:MI') AS horario_inicio,
      s.dia + s.horario_inicio > CURRENT_TIMESTAMP AS sessao_disponivel
    FROM sessoes s
    JOIN salas sa ON sa.id = s.sala_id
    WHERE s.id = $1
  `;

  try {
    const { rows } = await db.query(query, [sessaoId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Sessão não encontrada.' });
    res.json(rows[0]);
  } catch (err) {
    console.error('Erro ao buscar sessão:', err);
    res.status(500).json({ error: 'Erro ao buscar sessão.' });
  }
});

const sessoesPorFilmeQuery = `
    SELECT
      s.id AS sessao_id,
      s.filme_id,
      f.titulo AS filme_titulo,
      TO_CHAR(CASE WHEN f.estreia::date < CURRENT_DATE THEN CURRENT_DATE ELSE f.estreia::date END, 'YYYY-MM-DD') AS data_estreia,
      TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS data_hoje,
      TO_CHAR(
        CASE WHEN f.estreia::date < CURRENT_DATE THEN CURRENT_DATE ELSE f.estreia::date END + 20,
        'YYYY-MM-DD'
      ) AS data_maxima_agendamento,
      COALESCE(f.preco, ${PRECO_INGRESSO}) AS preco,
      s.sala_id,
      sa.nome AS sala_nome,
      TO_CHAR(s.dia, 'YYYY-MM-DD') AS dia,
      TO_CHAR(s.horario_inicio, 'HH24:MI') AS horario_inicio,
      s.dia + s.horario_inicio > CURRENT_TIMESTAMP AS sessao_disponivel
    FROM sessoes s
    JOIN salas sa ON sa.id = s.sala_id
    JOIN filmes f ON f.id = s.filme_id
    WHERE s.filme_id = $1
    ORDER BY
      CASE WHEN s.dia + s.horario_inicio > CURRENT_TIMESTAMP THEN 0 ELSE 1 END,
      CASE WHEN s.dia + s.horario_inicio > CURRENT_TIMESTAMP THEN s.dia + s.horario_inicio END ASC,
      CASE WHEN s.dia + s.horario_inicio <= CURRENT_TIMESTAMP THEN s.dia + s.horario_inicio END DESC,
      s.id ASC
  `;

app.get('/filmes/:id/sessoes', async (req, res) => {
  const filmeId = parsePositiveInteger(req.params.id);
  if (!filmeId) return res.status(400).json({ error: 'Identificador de filme inválido.' });

  try {
    const { rows } = await db.query(sessoesPorFilmeQuery, [filmeId]);
    res.json(rows);
  } catch (err) {
    console.error('Erro ao listar sessões do filme:', err);
    res.status(500).json({ error: 'Erro ao listar sessões do filme.' });
  }
});

app.get('/filmes/:id/sessao', async (req, res) => {
  const filmeId = parsePositiveInteger(req.params.id);
  if (!filmeId) return res.status(400).json({ error: 'Identificador de filme inválido.' });

  try {
    const { rows } = await db.query(`${sessoesPorFilmeQuery} LIMIT 1`, [filmeId]);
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
  const salaId = parsePositiveInteger(req.params.id);
  const sessaoId = parsePositiveInteger(req.query.sessao_id);
  const diaAgendamento = parseDateOnly(req.query.dia_agendamento);
  if (!salaId || !sessaoId || !diaAgendamento) {
    return res.status(400).json({
      error: 'Informe uma sala, uma sessão e uma data de agendamento válidas.'
    });
  }

  const query = `
    SELECT
      a.id, a.fileira, a.numero,
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM ingressos i
          JOIN sessoes reservada ON reservada.id = i.sessao_id
          WHERE i.assento_id = a.id
            AND reservada.filme_id = atual.filme_id
            AND i.agenda = $3::date + atual.horario_inicio
        ) THEN 'ocupado'
        ELSE 'disponivel'
      END AS status_visual
    FROM assentos a
    JOIN sessoes atual ON atual.id = $1 AND atual.sala_id = a.sala_id
    WHERE a.sala_id = $2
    ORDER BY a.fileira DESC, a.numero ASC;
  `;

  try {
    const sessionResult = await db.query(
      `SELECT s.sala_id,
              TO_CHAR(CASE WHEN f.estreia::date < CURRENT_DATE THEN CURRENT_DATE ELSE f.estreia::date END, 'YYYY-MM-DD') AS data_estreia,
              TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS data_hoje
       FROM sessoes s
       JOIN filmes f ON f.id = s.filme_id
       WHERE s.id = $1`,
      [sessaoId]
    );
    if (sessionResult.rows.length === 0 ||
        Number(sessionResult.rows[0].sala_id) !== salaId) {
      return res.status(404).json({ error: 'Sessão não encontrada para esta sala.' });
    }

    const janelaError = validarJanelaAgendamento(
      diaAgendamento,
      sessionResult.rows[0].data_estreia,
      sessionResult.rows[0].data_hoje,
      false
    );
    if (janelaError) return res.status(janelaError.status).json({ error: janelaError.message });

    const { rows } = await db.query(query, [sessaoId, salaId, diaAgendamento]);
    if (rows.length === 0) {
      const { rowCount } = await db.query(
        'SELECT 1 FROM sessoes WHERE id = $1 AND sala_id = $2',
        [sessaoId, salaId]
      );
      if (rowCount === 0) {
        return res.status(404).json({ error: 'Sessão não encontrada para esta sala.' });
      }
    }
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
    cartao_cvc,
    nome_titular,
    validade_cartao,
    dia_agendamento,
    sessao_id,
    sala_id,
    assento_ids
  } = req.body;
  const nomeCliente = typeof nome === 'string' ? nome.trim() : '';
  const emailCliente = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const diaAgendamento = parseDateOnly(dia_agendamento);
  const sessaoId = parsePositiveInteger(sessao_id);
  const salaId = parsePositiveInteger(sala_id);
  const assentos = Array.isArray(assento_ids)
    ? assento_ids.map(parsePositiveInteger)
    : [];

  if (nomeCliente.length < 3 || !emailCliente || !meio_pagamento || !diaAgendamento ||
      !sessaoId || !salaId || assentos.length === 0 ||
      assentos.some((assentoId) => !assentoId) ||
      new Set(assentos).size !== assentos.length) {
    return res.status(400).json({
      error: 'Informe nome, email, data, sessão, sala e assentos válidos, sem repetir assentos.'
    });
  }

  if (!validarNomeCompleto(nomeCliente)) {
    return res.status(400).json({
      error: 'Informe seu nome completo válido, contendo nome e sobrenome.'
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailCliente)) {
    return res.status(400).json({ error: 'Informe um email válido.' });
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
    : `****${dadosPagamentoInformados.replace(/\D/g, '').slice(-4)}`;

  if (meioPagamentoEscolhido === 'pix' && !dadosPagamentoInformados) {
    return res.status(400).json({
      error: 'Informe o código Pix.'
    });
  }

  if (meioPagamentoEscolhido === 'cartao') {
    const numeroCartao = dadosPagamentoInformados.replace(/\D/g, '');
    const bandeira = detectarBandeiraCartao(numeroCartao);
    const cvc = String(cartao_cvc || '').replace(/\D/g, '');
    const validade = String(validade_cartao || '').trim();
    const validadeRegex = /^(\d{2})\/(\d{2})$/;
    const validadeMatch = validade.match(validadeRegex);
    const titular = typeof nome_titular === 'string' ? nome_titular.trim() : '';

    if (!bandeira || !validarCartaoLuhn(numeroCartao)) {
      return res.status(400).json({
        error: 'Número de cartão inválido ou bandeira não reconhecida.'
      });
    }

    if (!validadeMatch) {
      return res.status(400).json({ error: 'Informe a validade do cartão no formato MM/AA.' });
    }

    const mes = Number(validadeMatch[1]);
    const ano = Number(`20${validadeMatch[2]}`);
    const agora = new Date();
    if (mes < 1 || mes > 12 || ano < agora.getFullYear() ||
        (ano === agora.getFullYear() && mes < agora.getMonth() + 1)) {
      return res.status(400).json({ error: 'Cartão vencido ou validade inválida.' });
    }

    const tamanhoCvc = bandeira === 'American Express' ? 4 : 3;
    if (!new RegExp(`^\\d{${tamanhoCvc}}$`).test(cvc)) {
      return res.status(400).json({ error: 'Código de segurança do cartão inválido.' });
    }

    const nomeNormalizado = nomeCliente.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const titularNormalizado = titular.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!titular || nomeNormalizado !== titularNormalizado) {
      return res.status(400).json({
        error: 'O nome no cartão deve ser igual ao nome completo do titular.'
      });
    }
  }

  let client;
  let transactionStarted = false;
  try {
    client = await db.connect();
    await client.query('BEGIN');
    transactionStarted = true;

    const scheduleResult = await client.query(
      `SELECT s.filme_id, s.sala_id,
              TO_CHAR(s.dia, 'YYYY-MM-DD') AS dia,
              TO_CHAR(s.horario_inicio, 'HH24:MI:SS') AS horario_inicio,
              TO_CHAR(CASE WHEN f.estreia::date < CURRENT_DATE THEN CURRENT_DATE ELSE f.estreia::date END, 'YYYY-MM-DD') AS data_estreia,
              TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS data_hoje,
              COALESCE(f.preco, $2) AS preco
       FROM sessoes s
       JOIN filmes f ON f.id = s.filme_id
       WHERE s.id = $1`,
      [sessaoId, PRECO_INGRESSO]
    );

    if (scheduleResult.rows.length === 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(404).json({ error: 'Sessão não encontrada.' });
    }

    const sessao = scheduleResult.rows[0];
    if (Number(sessao.sala_id) !== salaId) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(400).json({ error: 'A sessão selecionada não pertence a esta sala.' });
    }

    const janelaError = validarJanelaAgendamento(
      diaAgendamento,
      sessao.data_estreia,
      sessao.data_hoje
    );
    if (janelaError) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(janelaError.status).json({ error: janelaError.message });
    }

    const horarioAgendamento = sessao.horario_inicio;
    const agenda = `${diaAgendamento} ${horarioAgendamento}`;
    const chaveSessao = `${sessao.filme_id}|${agenda}`;
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtext('cinemark-seat-reservation'), hashtext($1))`,
      [chaveSessao]
    );

    const assentosSala = await client.query(
      'SELECT id FROM assentos WHERE sala_id = $1 AND id = ANY($2::integer[])',
      [salaId, assentos]
    );
    if (assentosSala.rowCount !== assentos.length) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(400).json({ error: 'Um ou mais assentos não pertencem à sala selecionada.' });
    }

    const occupiedResult = await client.query(
      `SELECT i.assento_id, a.fileira, a.numero
       FROM ingressos i
       JOIN sessoes reservada ON reservada.id = i.sessao_id
       JOIN assentos a ON a.id = i.assento_id
       WHERE reservada.filme_id = $1
         AND i.agenda = $2::timestamp
         AND i.assento_id = ANY($3::integer[])
       LIMIT 1`,
      [sessao.filme_id, agenda, assentos]
    );

    if (occupiedResult.rows.length > 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      const assentoOcupado = occupiedResult.rows[0];
      const codigoAssento = `${assentoOcupado.fileira}${assentoOcupado.numero}`;
      const [ano, mes, dia] = diaAgendamento.split('-');
      return res.status(409).json({
        error: `Para o dia ${dia}/${mes}/${ano}, o assento ${codigoAssento} já está reservado. Troque o assento ou a data para prosseguir com a reserva.`
      });
    }

    const idClienteResult = await client.query(
      `SELECT nextval(
        pg_get_serial_sequence('public.registro_clientes', 'id_cliente')::regclass
      ) AS id_cliente`
    );
    const clienteId = idClienteResult.rows[0].id_cliente;
    const numeroPedido = `CINE${clienteId}`;
    const senhaReserva = gerarSenhaDeReserva();

    await client.query(
      `INSERT INTO registro_clientes
       (id_cliente, nome, email, senha, meio_pagamento, dados_pagamento,
        codigo_s, pedido, dia_agendamento)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        clienteId,
        nomeCliente,
        emailCliente,
        senhaReserva,
        meioPagamentoEscolhido,
        dadosPagamentoValor,
        '--',
        numeroPedido,
        agenda
      ]
    );

    const ingressosResult = await client.query(
      `INSERT INTO ingressos
       (id, sessao_id, assento_id, usuario_id, data_compra, status, id_cliente, agenda)
       SELECT
         nextval(pg_get_serial_sequence('public.ingressos', 'id')::regclass),
         $1, assento_id, $2, CURRENT_TIMESTAMP, 'Reservado', $2, $4::timestamp
       FROM unnest($3::integer[]) AS selecionado(assento_id)
       RETURNING id, assento_id`,
      [sessaoId, clienteId, assentos, agenda]
    );

    await client.query('COMMIT');
    transactionStarted = false;
    res.json({
      message: 'Assento(s) reservado(s) com sucesso!',
      clienteId,
      assentos: ingressosResult.rows.map((ingresso) => ingresso.assento_id),
      codigo_pedido: numeroPedido,
      dia: diaAgendamento,
      horario: horarioAgendamento.slice(0, 5),
      valor_total: Number(sessao.preco) * assentos.length
    });
  } catch (err) {
    const assentoJaReservado = err.code === '23505' &&
      ['uc_sessao_assento', 'uc_sessao_assento_agenda'].includes(err.constraint);
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
        transactionStarted = false;
      } catch (rollbackErr) {
        console.error('Erro ao desfazer reserva:', rollbackErr);
      }
    }
    if (assentoJaReservado) {
      return res.status(409).json({
        error: 'Um ou mais assentos já estão reservados para este filme, dia e horário.'
      });
    }
    console.error('Erro ao realizar reserva:', err);
    res.status(500).json({ error: 'Erro ao reservar os assentos.' });
  } finally {
    if (client) client.release();
  }
});

app.get('/meus-pedidos', async (req, res) => {
  const email = typeof req.query.email === 'string' ? req.query.email.trim() : '';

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
      TO_CHAR(COALESCE(i.agenda, s.dia + s.horario_inicio), 'YYYY-MM-DD HH24:MI') AS dia_agendamento,
      i.data_compra AS data_compra,
      (
        SELECT COUNT(*) * COALESCE(f.preco, ${PRECO_INGRESSO})
        FROM ingressos total
        WHERE total.id_cliente = i.id_cliente
      ) AS valor_total,
      sa.nome AS sala,
      a.fileira AS fileira,
      a.numero AS numero_assento,
      i.status AS status_pagamento
    FROM ingressos i
    JOIN sessoes s ON i.sessao_id = s.id
    JOIN filmes f ON s.filme_id = f.id
    JOIN assentos a ON i.assento_id = a.id
    JOIN salas sa ON a.sala_id = sa.id
    JOIN registro_clientes c ON i.id_cliente = c.id_cliente
    WHERE LOWER(c.email) = LOWER($1)
    ORDER BY i.data_compra DESC, i.id DESC;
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
