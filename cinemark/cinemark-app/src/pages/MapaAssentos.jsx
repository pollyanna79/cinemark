import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import { Armchair, CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FaQrcode, FaCcVisa, FaCcMastercard, FaCcAmex, FaCcDiscover, FaCcDinersClub } from 'react-icons/fa';

const CODIGO_PIX = 'PIX1234567890ABCDEF';
const PRECO_INGRESSO = 20;

function formatarDataSessao(data) {
  if (!data) return 'Data indisponível';
  const [ano, mes, dia] = data.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

function obterDataPadraoAgendamento(sessao) {
  const { data_estreia: estreia, data_maxima_agendamento: limite, data_hoje: hoje } = sessao;
  if (!estreia || !limite || !hoje) return '';
  if (hoje < estreia) return estreia;
  return hoje > limite ? limite : hoje;
}

function janelaAgendamentoEsgotada(sessao) {
  return Boolean(
    sessao?.data_maxima_agendamento &&
    sessao?.data_hoje > sessao.data_maxima_agendamento
  );
}


export default function MapaAssentos() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [nomeNoCartao, setNomeNoCartao] = useState('');
  const [cartaoNumero, setCartaoNumero] = useState('');
  const [cartaoData, setCartaoData] = useState('');
  const [cartaoCvc, setCartaoCvc] = useState('');
  const [assentos, setAssentos] = useState([]);
  const [assentosCarregados, setAssentosCarregados] = useState(false);
  const [erroAssentos, setErroAssentos] = useState('');
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [dataAgendamento, setDataAgendamento] = useState('');
  const [meioPagamento, setMeioPagamento] = useState('cartão');
  const [mensagem, setMensagem] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  const [sessao, setSessao] = useState(null);
  const [sessoes, setSessoes] = useState([]);
  const [filmeCarregadoId, setFilmeCarregadoId] = useState(null);
  const [salaNome, setSalaNome] = useState('');
  const [filmeTitulo, setFilmeTitulo] = useState('');
  const [sessaoError, setSessaoError] = useState('');
  const sessoesCarregadas = filmeCarregadoId === id;
  const precoIngresso = Number(sessao?.preco ?? PRECO_INGRESSO);

  const copiarTexto = (texto) => {
  navigator.clipboard.writeText(texto);
  alert("Código copiado com sucesso!");
};

  useEffect(() => {
    let ativo = true;
    api.get(`/filmes/${id}/sessoes`)
      .then((res) => {
        if (!Array.isArray(res.data)) {
          throw new Error('A resposta de sessões não é válida.');
        }
        if (!ativo) return;

        setSessoes(res.data);
        if (res.data.length === 0) {
          setSessao(null);
          setAssentos([]);
          setAssentosCarregados(true);
          setSelectedSeats([]);
          setErroAssentos('');
          setSessaoError('Não há sessões futuras cadastradas para este filme.');
          return;
        }

        setSessao(res.data[0]);
        setDataAgendamento(obterDataPadraoAgendamento(res.data[0]));
        setAssentos([]);
        setAssentosCarregados(false);
        setErroAssentos('');
        setSelectedSeats([]);
        setSalaNome(res.data[0].sala_nome || `Sala ${res.data[0].sala_id}`);
        setFilmeTitulo(res.data[0].filme_titulo || 'Filme');
        setSessaoError('');
      })
      .catch((err) => {
        console.error(err);
        if (ativo) {
          setSessao(null);
          setDataAgendamento('');
          setSessoes([]);
          setAssentos([]);
          setAssentosCarregados(true);
          setSelectedSeats([]);
          setSalaNome('');
          setFilmeTitulo('');
          setSessaoError('Não foi possível carregar as sessões deste filme.');
        }
      })
      .finally(() => {
        if (ativo) setFilmeCarregadoId(id);
      });

    return () => {
      ativo = false;
    };
  }, [id]);

  useEffect(() => {
    if (!sessao || !dataAgendamento) return;

    let ativo = true;
    let timeoutId;

    const carregarAssentos = async () => {
      try {
        const response = await api.get(`/assentos/sala/${sessao.sala_id}`, {
          params: {
            sessao_id: sessao.sessao_id,
            dia_agendamento: dataAgendamento,
          },
        });
        if (ativo) {
          setAssentos(response.data);
          setSelectedSeats((selecionados) =>
            selecionados.filter((id) =>
              response.data.some((assento) =>
                assento.id === id && assento.status_visual === 'disponivel'
              )
            )
          );
          setErroAssentos('');
          setAssentosCarregados(true);
        }
      } catch (err) {
        console.error(err);
        if (ativo) {
          setErroAssentos('Não foi possível carregar os assentos. Tente novamente mais tarde.');
          setAssentosCarregados(true);
        }
      }

      if (ativo) timeoutId = window.setTimeout(carregarAssentos, 5000);
    };

    carregarAssentos();

    return () => {
      ativo = false;
      window.clearTimeout(timeoutId);
    };
  }, [sessao, dataAgendamento]);

  const handleSessionChange = (event) => {
    const sessaoSelecionada = sessoes.find(
      (item) => String(item.sessao_id) === event.target.value
    );
    if (!sessaoSelecionada) return;
    setSessao(sessaoSelecionada);
    setAssentos([]);
    setAssentosCarregados(false);
    setErroAssentos('');
    setSelectedSeats([]);
    setSalaNome(sessaoSelecionada.sala_nome || `Sala ${sessaoSelecionada.sala_id}`);
  };

  const handleAppointmentDateChange = (event) => {
    const data = event.target.value;
    if (data > sessao.data_maxima_agendamento) {
      setErro('Data de estreia esgotada.');
      return;
    }
    if (data && data < sessao.data_estreia) {
      setErro(`Escolha uma data a partir da estreia: ${formatarDataSessao(sessao.data_estreia)}.`);
      return;
    }
    setDataAgendamento(data);
    setAssentos([]);
    setAssentosCarregados(false);
    setErroAssentos('');
    setSelectedSeats([]);
    setErro('');
  };

  const fileirasAgrupadas = assentos.reduce((acc, assento) => {
    const letra = assento.fileira;
    if (!acc[letra]) acc[letra] = [];
    acc[letra].push(assento);
    return acc;
  }, {});

  const handleSeatSelect = (assento) => {
    if (assento.status_visual === 'ocupado') {
      setErro(
        `Para o dia ${formatarDataSessao(dataAgendamento)}, o assento ${assento.fileira}${assento.numero} já está reservado. Troque o assento ou a data para prosseguir com a reserva.`
      );
      return;
    }

    setSelectedSeats((prev) =>
      prev.includes(assento.id)
        ? prev.filter((seatId) => seatId !== assento.id)
        : [...prev, assento.id]
    );
    setErro('');
  };

const detectarBandeiraCartao = (numero) => {
  const digits = numero.replace(/\D/g, '');
  if (/^4\d{12}(\d{3})?(\d{3})?$/.test(digits) && [13, 16, 19].includes(digits.length)) return 'Visa';
  const prefixoMastercard = Number(digits.slice(0, 4));
  if ((/^5[1-5]\d{14}$/.test(digits)) ||
      (digits.length === 16 && prefixoMastercard >= 2221 && prefixoMastercard <= 2720)) return 'Mastercard';
  if (/^3[47]\d{13}$/.test(digits)) return 'American Express';
  if (/^(6011|65|64[4-9]|622)/.test(digits) && digits.length >= 16 && digits.length <= 19) return 'Discover';
  if (/^(401178|401179|431274|438935|451416|457393|457631|457632|504175|5067|509|627780|636297|636368|650|6516|6550)/.test(digits)) return 'Elo';
  if (/^(30[0-5]|36|38|39)\d{11,12}$/.test(digits)) return 'Diners Club';
  return null;
};

const validarNumeroCartao = (numero) => {
  const digits = numero.replace(/\D/g, '');
  if (!/^\d+$/.test(digits) || digits.length < 13) return false;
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

const validarValidade = (validade) => {
  const match = /^(\d{2})\/(\d{2})$/.exec(validade);
  if (!match) return false;
  const mes = Number(match[1]);
  const ano = Number(`20${match[2]}`);
  const dataAtual = new Date();
  const mesAtual = dataAtual.getMonth() + 1;
  const anoAtual = dataAtual.getFullYear();

  if (mes < 1 || mes > 12) return false;
  if (ano < anoAtual || (ano === anoAtual && mes < mesAtual)) return false;
  return true;
};

  const handleSubmit = async (event) => {
  event.preventDefault();
  setMensagem('');
  setErro('');

  // 1. Validação Geral de campos obrigatórios
  if (!nome.trim()) {
    setErro('Informe seu nome.');
    return;
  }
  if (!email.trim()) {
    setErro('Informe seu email.');
    return;
  }
  if (selectedSeats.length === 0) {
    setErro('Selecione pelo menos um assento no mapa antes de confirmar.');
    return;
  }
  if (!dataAgendamento) {
    setErro('Escolha o dia do agendamento.');
    return;
  }
  if (!sessao) {
    setErro('Selecione uma sessão disponível.');
    return;
  }
  if (janelaAgendamentoEsgotada(sessao)) {
    setErro('Data de estreia esgotada.');
    return;
  }

  // 2. Validação de Formatos
  const nomeNormalizado = nome.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const partesNome = nomeNormalizado.split(/\s+/).filter(Boolean);
  if (partesNome.length < 2 || partesNome.some((parte) => !/^[A-Za-z]{2,}$/.test(parte))) {
    return setErro("Digite seu nome completo, contendo nome e sobrenome.");
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email.trim())) return setErro("Email inválido.");
  // 3. Validação Específica de Cartão
  if (meioPagamento === 'cartão') {
    // Verifica se todos os campos do cartão foram preenchidos
    if (!cartaoNumero || !cartaoData || !cartaoCvc || !nomeNoCartao) {
      return setErro("Preencha todos os dados do cartão.");
    }
    
    const bandeira = detectarBandeiraCartao(cartaoNumero);
    if (!bandeira) return setErro("Bandeira não reconhecida.");
    if (!validarNumeroCartao(cartaoNumero)) return setErro("Número do cartão inválido.");

    const tamanhoCvc = bandeira === 'American Express' ? 4 : 3;
    if (!new RegExp(`^\\d{${tamanhoCvc}}$`).test(cartaoCvc.replace(/\D/g, ''))) {
      return setErro(`Código de segurança inválido. Use ${tamanhoCvc} dígitos.`);
    }

    // Validações de lógica do cartão
    const nomeCliente = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const nomeCartao = nomeNoCartao.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    
    if (nomeCliente !== nomeCartao) {
      return setErro("O nome no cartão deve ser igual ao nome do titular.");
    }
    if (!validarValidade(cartaoData)) return setErro("Cartão vencido ou vencimento inválido.");
  }

  setLoading(true);

  try {
    const response = await api.post('/reservar', {
      nome: nome.trim(),
      email: email.trim(),
      meio_pagamento: meioPagamento,
      dados_pagamento: meioPagamento === 'cartão'
        ? cartaoNumero.replace(/\D/g, '')
        : CODIGO_PIX,
      cartao_cvc: meioPagamento === 'cartão' ? cartaoCvc.replace(/\D/g, '') : undefined,
      nome_titular: meioPagamento === 'cartão' ? nomeNoCartao.trim() : undefined,
      validade_cartao: meioPagamento === 'cartão' ? cartaoData.trim() : undefined,
      dia_agendamento: dataAgendamento,
      sessao_id: sessao.sessao_id,
      sala_id: sessao.sala_id,
      assento_ids: selectedSeats,
    });

    // Limpeza após sucesso
    setNome(''); setEmail('');
    setCartaoNumero(''); setCartaoData(''); setCartaoCvc(''); setNomeNoCartao('');
    setMeioPagamento('cartão'); setSelectedSeats([]);

    const numeroPedido = response.data?.codigo_pedido || response.data?.pedido;
    window.alert(
      numeroPedido
        ? `Pedido confirmado com sucesso!\nNúmero do pedido: ${numeroPedido}`
        : 'Pedido confirmado com sucesso!'
    );
    navigate('/');

    setAssentos((prev) =>
      prev.map((assento) =>
        selectedSeats.includes(assento.id)
          ? { ...assento, status_visual: 'ocupado' }
          : assento
      )
    );
  } catch (submitErr) {
    console.error('Resposta da API ao finalizar o pedido:', submitErr?.response?.data || submitErr?.message);
    setErro(submitErr?.response?.data?.error || 'Erro ao reservar. Verifique as informações e tente novamente.');
  } finally {
    setLoading(false);
  }
};
  const selectedLabels = selectedSeats
    .map((seatId) => {
      const seat = assentos.find((item) => item.id === seatId);
      return seat ? `${seat.fileira}${seat.numero}` : seatId;
    })
    .filter(Boolean);

  const bandeiraCartao = detectarBandeiraCartao(cartaoNumero);

  const formatarNumeroCartao = (valor) =>
    valor.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim();

  const formatarValidade = (valor) => {
    const digits = valor.replace(/\D/g, '').slice(0, 4);
    return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  };
   

  return (
    
    <div className="container">
        <nav>
        <Link to="/" className="nav-button">Inicio</Link></nav>
      
      <div className="cinema-wrapper">
       
        <div className="screen-container">
          <div className="screen-curve"></div>
          <div className="screen-header">
            <h1 className="screen-title">{filmeTitulo}</h1>
            <h2 className="screen-subtitle">{salaNome}</h2>
          </div>
        </div>

        {sessoesCarregadas && sessaoError && <div className="alert alert-danger">{sessaoError}</div>}
        {mensagem && <div className="alert alert-success">{mensagem}</div>}

        <div className="cinema-room">
          {!sessoesCarregadas ? (
            <p>Carregando sessões...</p>
          ) : janelaAgendamentoEsgotada(sessao) ? (
            <p className="alert alert-danger" role="alert">Data de estreia esgotada.</p>
          ) : !dataAgendamento ? (
            <p>Escolha uma data de agendamento para carregar os assentos.</p>
          ) : erroAssentos ? (
            <p className="alert alert-danger" role="alert">{erroAssentos}</p>
          ) : !assentosCarregados ? (
            <p>Carregando assentos...</p>
          ) : Object.keys(fileirasAgrupadas).length === 0 ? (
            <p>Não há assentos cadastrados para esta sala.</p>
          ) : (
            Object.keys(fileirasAgrupadas).map((letra) => (
              <div key={letra} className="row">
                <div className="row-label">{letra}</div>
                <div className="row-seats">
                  {fileirasAgrupadas[letra].map((assento) => {
                    const isSelected = selectedSeats.includes(assento.id);
                    const assentoIndisponivel =
                      janelaAgendamentoEsgotada(sessao);
                    return (
                      <button
                        key={assento.id}
                        type="button"
                        className={`seat ${assento.status_visual} ${isSelected ? 'selected' : ''}`}
                        disabled={assentoIndisponivel}
                        onClick={() => handleSeatSelect(assento)}
                        title={
                          janelaAgendamentoEsgotada(sessao)
                            ? 'Data de estreia esgotada'
                            : assento.status_visual === 'ocupado'
                            ? 'Assento reservado'
                            : `Assento ${assento.fileira}${assento.numero}`
                        }
                      >
                        <Armchair className="seat-icon" />
                        <span className="seat-num">{assento.numero}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="row-label">{letra}</div>
              </div>
            ))
          )}
        </div>

        <div className="legend-cinema">
          <div className="leg-item">
            <Armchair className="free" size={18} /> Livre
          </div>
          <div className="leg-item">
            <Armchair className="occ" size={18} /> Reservado
          </div>
          <div className="leg-item">
            <Armchair className="selected" size={18} /> Selecionado
          </div>
        </div>

        <div className="reservation-panel">
          <h2>Finalize sua reserva</h2>
          <p>Selecione seus assentos e preencha seus dados para confirmar a compra.</p>

          <form className="reservation-form" onSubmit={handleSubmit}>
  {/* Campos Básicos */}
  <div className="field-group">
    <label>Nome</label>
    <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome completo" />
  </div>
  
  <div className="field-group">
    <label>Email</label>
    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" />
  </div>

  <fieldset className="schedule-panel">
    <legend>Agendamento da sessão</legend>
    <label className="field-group">
      <span>Sala e horário</span>
      <select
        value={sessao?.sessao_id || ''}
        onChange={handleSessionChange}
        disabled={!sessoesCarregadas || !sessoes.length}
        required
      >
        {!sessoes.length && <option value="">Nenhuma sessão futura disponível</option>}
        {sessoes.map((opcao) => (
          <option key={opcao.sessao_id} value={opcao.sessao_id}>
            {opcao.sala_nome} às {opcao.horario_inicio}
          </option>
        ))}
      </select>
    </label>
    {sessao && janelaAgendamentoEsgotada(sessao) ? (
      <p className="alert alert-danger" role="alert">Data de estreia esgotada.</p>
    ) : sessao ? (
      <>
        <p>
          Escolha uma data entre {formatarDataSessao(sessao.data_estreia)} e{' '}
          {formatarDataSessao(sessao.data_maxima_agendamento)}.
        </p>
        <label className="field-group">
          <span>Dia do agendamento</span>
          <input
            className="schedule-date-input"
            type="date"
            value={dataAgendamento}
            min={sessao.data_estreia}
            max={sessao.data_maxima_agendamento}
            onChange={handleAppointmentDateChange}
            required
          />
        </label>
      </>
    ) : (
      <p>{sessaoError || 'Carregando os dados da sessão...'}</p>
    )}
    <p>
      {!sessoesCarregadas
        ? 'Carregando sessões...'
        : sessao
          ? `Agendamento: ${dataAgendamento ? `${formatarDataSessao(dataAgendamento)} às ${sessao.horario_inicio}.` : 'selecione o dia.'}`
          : sessaoError || 'Não há sessão futura disponível.'}
    </p>
  </fieldset>

  <fieldset className="payment-choice">
    <legend>Meio de pagamento</legend>
    <div className="payment-options" role="radiogroup" aria-label="Meio de pagamento">
      <button
        className={`payment-option ${meioPagamento === 'cartão' ? 'is-selected' : ''}`}
        type="button"
        role="radio"
        aria-checked={meioPagamento === 'cartão'}
        onClick={() => setMeioPagamento('cartão')}
      >
        <CreditCard size={22} aria-hidden="true" />
        <span className="payment-option-copy">
          <strong>Cartão</strong>
          <small>Crédito ou débito</small>
        </span>
        <span className="payment-option-check" aria-hidden="true">✓</span>
      </button>
      <button
        className={`payment-option ${meioPagamento === 'pix' ? 'is-selected' : ''}`}
        type="button"
        role="radio"
        aria-checked={meioPagamento === 'pix'}
        onClick={() => setMeioPagamento('pix')}
      >
        <FaQrcode size={22} aria-hidden="true" />
        <span className="payment-option-copy">
          <strong>Pix</strong>
          <small>Pagamento rápido</small>
        </span>
        <span className="payment-option-check" aria-hidden="true">✓</span>
      </button>
    </div>
  </fieldset>

  {/* Renderização Condicional - MANTENHA ISSO DENTRO DO FORM */}
  <div className="payment-container">
    {meioPagamento === 'pix' ? (
      <div className="payment-box pix-box">
        <div className="payment-box-title">
          <span className="payment-icon pix-icon"><FaQrcode aria-hidden="true" /></span>
          <div>
            <h3>Pagamento via Pix</h3>
            <p>Copie o código para continuar.</p>
          </div>
        </div>
        <div className="pix-code">
          <input aria-label="Código Pix" readOnly value={CODIGO_PIX} />
          <button type="button" onClick={() => copiarTexto(CODIGO_PIX)}>Copiar código</button>
        </div>
      </div>
        
    ) : (
      <div className="payment-box card-box">
        <div className="payment-box-title">
          <span className="payment-icon card-icon"><CreditCard aria-hidden="true" /></span>
          <div>
            <h3>Dados do cartão</h3>
            <p>Informe os dados do titular.</p>
          </div>
        </div>
        <div className="card-fields">
          <label className="payment-field card-name-field">
            <span>Nome no cartão</span>
            <input
              autoComplete="cc-name"
              placeholder="Nome impresso no cartão"
              value={nomeNoCartao}
              onChange={(e) => setNomeNoCartao(e.target.value.toUpperCase())}
            />
          </label>
          <label className="payment-field card-number-field">
            <span>Número do cartão</span>
            <div className="card-number-control">
              <input
                autoComplete="cc-number"
                inputMode="numeric"
                maxLength="23"
                placeholder="0000 0000 0000 0000"
                value={cartaoNumero}
                onChange={(e) => setCartaoNumero(formatarNumeroCartao(e.target.value))}
              />
              {bandeiraCartao && (
                <span className={`card-brand brand-${bandeiraCartao.toLowerCase().replace(/\s/g, '-')}`} aria-label={`Bandeira ${bandeiraCartao}`}>
                  {bandeiraCartao === 'Visa' && <FaCcVisa />}
                  {bandeiraCartao === 'Mastercard' && <FaCcMastercard />}
                  {bandeiraCartao === 'American Express' && <FaCcAmex />}
                  {bandeiraCartao === 'Discover' && <FaCcDiscover />}
                  {bandeiraCartao === 'Diners Club' && <FaCcDinersClub />}
                  {bandeiraCartao === 'Elo' && <span className="elo-brand">elo</span>}
                </span>
              )}
            </div>
          </label>
          <label className="payment-field">
            <span>Validade</span>
            <input
              autoComplete="cc-exp"
              inputMode="numeric"
              maxLength="5"
              placeholder="MM/AA"
              value={cartaoData}
              onChange={(e) => setCartaoData(formatarValidade(e.target.value))}
            />
          </label>
          <label className="payment-field">
            <span>Código de segurança</span>
            <input
              autoComplete="cc-csc"
              inputMode="numeric"
              maxLength={bandeiraCartao === 'American Express' ? 4 : 3}
              placeholder="CVC"
              value={cartaoCvc}
              onChange={(e) => setCartaoCvc(e.target.value.replace(/\D/g, '').slice(0, bandeiraCartao === 'American Express' ? 4 : 3))}
            />
          </label>
        </div>
        <p className="secure-info">Somente os quatro últimos dígitos são registrados. O código de segurança não é armazenado.</p>
      </div>
    )}
  </div>

  {/* Resumo e Botão */}
  <div className="field-group selected-summary">
    <strong>Assentos selecionados:</strong>
    <span>{selectedLabels.length > 0 ? selectedLabels.join(', ') : 'Nenhum assento selecionado'}</span>
    <span>{selectedSeats.length} ingresso(s) × R$ {precoIngresso.toFixed(2).replace('.', ',')}</span>
    <strong>Total da compra: R$ {(selectedSeats.length * precoIngresso).toFixed(2).replace('.', ',')}</strong>
  </div>
  
  {erro && <div className="alert alert-danger" role="alert">{erro}</div>}

  <button
    className="btn-submit"
    type="submit"
    disabled={loading || !sessao || !dataAgendamento || selectedSeats.length === 0 || janelaAgendamentoEsgotada(sessao)}
  >
    {loading ? 'Enviando reserva...' : 'Confirmar reserva'}
  </button>
</form>
        </div>
      </div>
    </div>
  );
}
