(function () {
  'use strict';

  var estado = {
    modo: 'pdf',
    dados: null,
    anexos: {},
    hibridoPDF: false,
    completoPDF: false,
    anoCalculo: null,
    ultimoManual: null
  };

  var ICONE_DOC = '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>';
  var ICONE_ALERTA = '<svg viewBox="0 0 24 24"><path d="M12 9v4m0 4h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>';
  var ICONE_ALERTA_CIRC = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/></svg>';

  var ANEXOS_CURTOS = {
    I: 'I — Comércio',
    II: 'II — Indústria',
    III: 'III — Serviços',
    IV: 'IV — Serviços',
    V: 'V — Serviços'
  };

  var NOMES_TRIBUTOS = {
    IRPJ: 'IRPJ',
    CSLL: 'CSLL',
    COFINS: 'COFINS',
    PIS: 'PIS/Pasep',
    CBS: 'CBS',
    CPP: 'INSS/CPP',
    IPI: 'IPI',
    ICMS: 'ICMS',
    ISS: 'ISS',
    IBS: 'IBS'
  };

  var ORDEM_TRIBUTOS = ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CBS', 'CPP', 'IPI', 'ICMS', 'ISS', 'IBS'];

  /* Tabela de partilha por tributo. Usada tanto pelo relatório do PDF quanto
     pelo cálculo manual; recebe as diferenças de cada fluxo por parâmetro. */
  function tabelaPartilhaHTML(resultado, temValor, receita, rotuloValor, foraFn) {
    var html = '<table class="partilha">';
    html += '<thead><tr><th>Tributo</th><th>% da partilha</th><th>Alíquota</th>' +
      (temValor ? '<th>' + rotuloValor + '</th>' : '') + '</tr></thead><tbody>';
    ORDEM_TRIBUTOS.forEach(function (chave) {
      if (resultado.partilha[chave] == null) return;
      var aliquota = resultado.aliquotasTributos[chave] || 0;
      var fora = foraFn ? foraFn(chave, resultado) : false;
      html += '<tr' + (fora ? ' class="fora"' : '') + '>';
      html += '<td>' + NOMES_TRIBUTOS[chave] + '</td>';
      html += '<td>' + pct(resultado.partilha[chave], 2) + '</td>';
      html += '<td>' + pct(aliquota, 5) + '</td>';
      if (temValor) html += '<td>' + moeda(receita * aliquota / 100) + '</td>';
      html += '</tr>';
    });
    html += '<tr class="total"><td>Total</td><td>100,00%</td><td>' + pct(resultado.efetiva, 5) + '</td>' +
      (temValor ? '<td>' + moeda(receita * resultado.efetiva / 100) + '</td>' : '') + '</tr>';
    html += '</tbody></table>';
    return html;
  }

  function $(id) { return document.getElementById(id); }

  function num(valor, casas) {
    var c = casas == null ? 2 : casas;
    return Number(valor).toLocaleString('pt-BR', {
      minimumFractionDigits: c,
      maximumFractionDigits: c
    });
  }

  function moeda(valor) {
    return 'R$ ' + num(valor);
  }

  function pct(valor, casas) {
    return num(valor, casas) + '%';
  }

  function esc(texto) {
    return String(texto == null ? '' : texto).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function valorInput(texto) {
    var s = String(texto || '').trim().replace(/[R$%\s]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    }
    return Number(s) || 0;
  }

  function listaReceitas(texto) {
    if (!String(texto || '').trim()) return { valores: [] };
    var partes = String(texto).trim().split(/[;\n]+/);
    var valores = [];
    for (var i = 0; i < partes.length; i++) {
      var parte = partes[i].trim().replace(/[R$\s]/g, '');
      if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(parte)) {
        return { erro: 'Revise a lista de receitas. Use valores em reais separados por ponto e vírgula, por exemplo: 10.000,00; 12.500,00; 0,00.' };
      }
      valores.push(valorInput(parte));
    }
    return { valores: valores };
  }

  function chip(rotulo, principal, complemento) {
    return '<div class="chip"><span>' + esc(rotulo) + '</span><strong>' + principal + '</strong>' +
      (complemento ? '<small>' + complemento + '</small>' : '') + '</div>';
  }

  function meta(rotulo, principal, complemento) {
    return '<div class="meta"><span>' + esc(rotulo) + '</span><strong>' + principal + '</strong>' +
      (complemento ? '<small class="hint">' + complemento + '</small>' : '') + '</div>';
  }

  function rotuloAtividade(descricao) {
    var d = String(descricao || '').toLowerCase();
    var base;
    if (/revenda de mercadorias/.test(d)) base = 'Revenda de mercadorias';
    else if (/loca[cç][aã]o de bens m[óo]veis/.test(d)) base = 'Locação de bens móveis';
    else if (/presta[cç][aã]o de servi[cç]os/.test(d)) base = 'Prestação de serviços';
    else if (/ind[uú]stria|industrializa/.test(d)) base = 'Industrialização';
    else base = String(descricao || '').slice(0, 90);

    if (/monof[aá]sica/.test(d)) base += ' · monofásico';
    // Substituição tributária de ICMS (não de ISS)
    if (/substitui[cç][aã]o tribut[aá]ria(?! de iss)/.test(d)) base += ' · ICMS ST';
    // Retenção de ISS: só quando diz "com retenção/... de ISS"
    if (/com reten[cç][aã]o[\s\/]*substitui[cç][aã]o tribut[aá]ria de iss/.test(d)) base += ' · ISS retido';
    return base;
  }

  function ehMercadoria(descricao) {
    return /revenda de mercadorias|com[ée]rcio|industrializa|ind[uú]stria/i.test(descricao || '');
  }

  function issRetido(descricao) {
    return /com reten[cç][aã]o[\s\/]*substitui[cç][aã]o tribut[aá]ria de iss/i.test(descricao || '');
  }

  /* Último PA cujo DAS já venceu (dia 20 do mês seguinte). */
  function paMaisRecente(hoje) {
    var dia = hoje.getDate();
    var mes = hoje.getMonth() + 1;
    var ano = hoje.getFullYear();
    mes -= dia >= 20 ? 1 : 2;
    while (mes < 1) { mes += 12; ano -= 1; }
    return { mes: mes, ano: ano };
  }

  function fmtPA(p) {
    return (p.mes < 10 ? '0' + p.mes : p.mes) + '/' + p.ano;
  }

  function mesesDeDiferenca(de, para) {
    return (para.ano - de.ano) * 12 + (para.mes - de.mes);
  }

  /* ---------- estados do painel ---------- */

  function renderVazio(titulo, texto) {
    $('resultado').innerHTML =
      '<div class="vazio">' +
        '<span class="vazio-icon" aria-hidden="true">' + ICONE_DOC + '</span>' +
        '<h2>' + esc(titulo) + '</h2>' +
        '<p>' + esc(texto) + '</p>' +
      '</div>';
  }

  function renderErro(mensagem) {
    $('resultado').innerHTML =
      '<div class="vazio">' +
        '<span class="vazio-icon erro" aria-hidden="true">' + ICONE_ALERTA_CIRC + '</span>' +
        '<h2>Não foi possível calcular</h2>' +
        '<p>' + esc(mensagem) + '</p>' +
      '</div>';
  }

  function renderCarregando(nome) {
    $('resultado').innerHTML =
      '<div class="loading">' +
        '<span class="spinner" aria-hidden="true"></span>' +
        '<strong>Lendo o extrato…</strong>' +
        '<span>' + esc(nome) + '</span>' +
      '</div>';
  }

  /* ---------- resultado do PDF ---------- */

  function renderTributosCard(atividade, resultado, descricao, compacto) {
    var receitaAtividade = atividade.receita != null ? atividade.receita : 0;
    var temValor = receitaAtividade > 0;
    var foraFn = function (chave) {
      return (resultado.anexo === 'IV' && chave === 'ISS') ||
        (resultado.hibrido && (chave === 'CBS' || chave === 'IBS')) ||
        (issRetido(descricao) && chave === 'ISS');
    };
    var html = '<div class="tributos-card' + (compacto ? ' tributos-card-compacto' : '') + '">';
    html +=   '<div class="tributos-head"><strong>Tributos do Anexo ' + esc(resultado.anexo) + ' — ' +
              num(resultado.faixa, 0) + 'ª faixa</strong>' +
              '<span>conferência' + (compacto ? '' : ' · não sai na impressão') + '</span></div>';
    html +=   '<div class="tributos-scroll">';
    html += tabelaPartilhaHTML(resultado, temValor, receitaAtividade, 'Valor (R$)', foraFn);
    html +=   '</div>';
    html +=   '<p class="tributos-nota' + (compacto ? ' tributos-nota-compacto' : '') + '">Alíquota = efetiva × partilha. Valor = receita da atividade no PA × alíquota.' +
              (resultado.anexo === 'IV' ? ' No Anexo IV, o ISS é recolhido fora do DAS.' : '') +
              (issRetido(descricao) ? ' ISS retido: não entra no DAS desta atividade.' : '') + '</p>';
    html += '</div>';
    return html;
  }

  function renderDetalhesCompletos(d) {
    function item(rotulo, valor) {
      return valor ? '<span><b>' + rotulo + '</b> ' + esc(valor) + '</span>' : '';
    }
    var linha1 = item('CNPJ', d.cnpj) + item('Abertura', d.dataAbertura) +
      item('Gerado', d.dataGeracao) + item('Apurado', d.dataApuracao);
    var linha2 = item('DAS', d.numeroDAS) + item('PGDAS-D', d.versaoPGDAS);
    if (!linha1 && !linha2) return '';
    return '<div class="detalhes-completos">' +
      '<h3>Detalhes do extrato</h3>' +
      (linha1 ? '<p class="detalhes-linha">' + linha1 + '</p>' : '') +
      (linha2 ? '<p class="detalhes-linha">' + linha2 + '</p>' : '') +
      '</div>';
  }

  function anexoEfetivo(atividade, i) {
    return Object.prototype.hasOwnProperty.call(estado.anexos, i)
      ? estado.anexos[i]
      : (atividade.anexo || '');
  }

  function renderServicoSimulado(d, dadosBase) {
    var semServico = d.atividades.every(function (a, i) {
      var anexo = anexoEfetivo(a, i);
      return anexo !== 'III' && anexo !== 'IV' && anexo !== 'V';
    });
    if (!semServico) return '';

    var linhas = ['III', 'IV', 'V'].map(function (anexo) {
      var r = TABELAS.calcular({
        ano: d.ano,
        anexo: anexo,
        rbt12: dadosBase.rbt12,
        rbt12p: dadosBase.rbt12p,
        usouRBT12p: dadosBase.usouRBT12p,
        primeiraFaixaForcada: dadosBase.primeiraFaixaForcada,
        hibrido: estado.hibridoPDF
      });
      if (r.erro) return '';
      var iss = r.aliquotasTributos.ISS != null ? pct(r.aliquotasTributos.ISS, 5) : '—';
      return '<tr><td>Anexo ' + anexo + '</td><td>' + pct(r.nominal, 2) +
        '</td><td>' + iss + '</td><td>' + pct(r.efetiva, 5) + '</td></tr>';
    }).join('');

    if (!linhas) return '';
    return '<div class="servico-sim">' +
      '<div class="servico-sim-head"><strong>Se emitir nota de serviço</strong><span>mesma base do extrato</span></div>' +
      '<table class="servico-sim-tabela">' +
      '<thead><tr><th>Anexo</th><th>Nominal</th><th>ISS efetivo</th><th>Efetiva</th></tr></thead>' +
      '<tbody>' + linhas + '</tbody>' +
      '</table>' +
      '<p class="servico-sim-nota">III: serviços em geral. IV: construção civil, limpeza e vigilância — ISS e INSS/CPP pagos fora do DAS. V: profissão regulamentada com Fator R abaixo de 28%. O anexo depende do serviço emitido.</p>' +
      '</div>';
  }

  function renderPDF() {
    var d = estado.dados;
    if (!d) { renderVazio('Importe o extrato do PGDAS-D para começar.', 'O PDF é lido no seu navegador e não sai do computador.'); return; }

    var anoCalc = estado.anoCalculo || d.ano; // aba escolhida (2026 ou 2027/2028)
    if (anoCalc > 2028) {
      renderErro('Este extrato é de ' + d.ano + '. As tabelas de transição a partir de 2029 ainda não estão incluídas nesta versão.');
      return;
    }
    var dadosBase = TABELAS.baseDoExtrato(d);
    if (dadosBase.erro) { renderErro(dadosBase.erro); return; }
    if (!dadosBase.primeiraFaixaForcada && (!dadosBase.rbt12 && !dadosBase.rbt12p)) {
      renderErro('Não encontrei RBT12 ou RBT12p no extrato. Verifique o PDF ou informe os dados manualmente.');
      return;
    }
    var baseSelecionada = Number(dadosBase.rbt12p) || Number(dadosBase.rbt12) || 0;
    if (baseSelecionada > 4800000) {
      renderErro('A base usada no cálculo (' + moeda(baseSelecionada) + ') supera R$ 4.800.000,00.');
      return;
    }

    var baseNota = dadosBase.primeiraFaixaForcada
      ? 'Regra de início de atividade: primeira faixa'
      : (dadosBase.usouRBT12p ? 'Base proporcionalizada: ' + moeda(baseSelecionada) : 'Base: RBT12 ' + moeda(baseSelecionada));

    var html = '';
    html += '<div class="empresa">';
    html +=   '<div>';
    html +=     '<p class="eyebrow" style="color:#067a54">Extrato importado</p>';
    html +=     '<h2>' + esc(d.nome || 'Contribuinte') + '</h2>';
    html +=     '<p>CNPJ ' + esc(d.cnpj || '—') + ' · ' + d.atividades.length + ' atividade' + (d.atividades.length > 1 ? 's' : '') + ' no extrato</p>';
    html +=   '</div>';
    html +=   '<div class="pa"><span>Período de apuração</span>' + esc(d.pa || '—') + '</div>';
    html += '</div>';

    html += '<div class="tabs-ano" role="group" aria-label="Tributos por ano">' +
      '<button class="tab-ano' + (anoCalc === d.ano ? ' is-active' : '') + '" type="button" data-ano="' + d.ano + '" aria-pressed="' + (anoCalc === d.ano ? 'true' : 'false') + '">' + d.ano + ' — tabela do extrato</button>' +
      '<button class="tab-ano' + (anoCalc === 2027 ? ' is-active' : '') + '" type="button" data-ano="2027" aria-pressed="' + (anoCalc === 2027 ? 'true' : 'false') + '">2027–2028 — CBS/IBS</button>' +
      '</div>';

    if (anoCalc !== d.ano) {
      html += '<div class="alerta alerta-info">' + ICONE_ALERTA_CIRC +
        '<div><strong>Projeção 2027–2028 (Res. CGSN 196/2026).</strong> PIS/Pasep e COFINS são extintos; a mesma carga passa a CBS (17,95%) e IBS (0,20%). A alíquota nominal não muda. Atualizado em 30/12/2026: em jan./fev. de 2027 valem os tributos atuais até 28/02/2027 e a cobrança de CBS/IBS começa só em 01/03/2027; no Simples puro, sem destaque obrigatório até 28/02/2027. Pela Resolução CGSN nº 200/2026, o DAS de jan./fev. de 2027 é apurado pela tributação em vigor em 31/12/2026 (Anexos I a V da Resolução CGSN nº 140/2018), sem parcela de IBS/CBS nesse bimestre.</div></div>';
    }

    html += '<div class="chips">';
    html += chip(dadosBase.primeiraFaixaForcada ? 'Enquadramento' : 'Base de cálculo', dadosBase.primeiraFaixaForcada ? '1ª faixa' : moeda(baseSelecionada), baseNota);
    html += chip('Receita do PA', moeda(d.rpa || 0), 'competência ' + esc(d.pa || '—'));
    if (d.fatorR != null) {
      html += chip('Fator R', pct(d.fatorR * 100, 0), 'Anexo ' + esc(d.fatorAnexo || '—') + (d.folha ? ' · folha ' + moeda(d.folha) : ''));
    } else {
      html += chip('Fator R', 'Não se aplica', 'nenhuma atividade sujeita ao fator');
    }
    html += '</div>';

    var referencia = paMaisRecente(new Date());
    if (d.mes && d.ano && mesesDeDiferenca(d, referencia) > 0) {
      html += '<div class="alerta">' + ICONE_ALERTA +
        '<div><strong>Extrato de um período anterior.</strong> Este é o PA ' + esc(d.pa || '—') +
        ', mas o PA ' + fmtPA(referencia) + ' já está disponível. A alíquota muda quando a RBT12 muda — ' +
        'importe o extrato mais recente antes de emitir.</div></div>';
    }

    html += '<div class="section-mini">';
    html +=   '<div><h3>Alíquota por atividade</h3><p>A alíquota do campo, o ISS efetivo e a carga total, lado a lado.</p></div>';
    if (anoCalc >= 2027) {
      html += '<label class="toggle-hibrido"><input type="checkbox" id="hibrido-pdf"' + (estado.hibridoPDF ? ' checked' : '') + '> Simples híbrido</label>';
    }
    html += '<label class="toggle-completo"><input type="checkbox" id="completo-pdf"' + (estado.completoPDF ? ' checked' : '') + '> Relatório completo</label>';
    html += '</div>';

    html += '<div class="destaque-portal">' + ICONE_ALERTA_CIRC +
      '<div><strong>Copie o cartão verde para o campo “Alíquota no Simples Nacional”.</strong> ' +
      'É a alíquota nominal (Guia do Emissor, p. 82 e 84; art. 9º do Decreto 8.264/2014). ' +
      'O cartão azul é a alíquota efetiva do ISS; a efetiva geral serve só para conferir o DAS.</div></div>';

    if (estado.completoPDF) {
      html += renderDetalhesCompletos(d);
    }

    d.atividades.forEach(function (atividade, i) {
      var anexo = anexoEfetivo(atividade, i);

      var resultado = null;
      if (anexo) {
        resultado = TABELAS.calcular({
          ano: anoCalc,
          anexo: anexo,
          rbt12: dadosBase.rbt12,
          rbt12p: dadosBase.rbt12p,
          usouRBT12p: dadosBase.usouRBT12p,
          primeiraFaixaForcada: dadosBase.primeiraFaixaForcada,
          hibrido: estado.hibridoPDF
        });
      }

      var descricao = atividade.descricao || '';

      var dadosAtividade = [];
      if (atividade.receita != null) dadosAtividade.push('Receita ' + moeda(atividade.receita));
      if (atividade.totalDAS != null) dadosAtividade.push('DAS ' + moeda(atividade.totalDAS));

      var tags = '';
      if (ehMercadoria(descricao)) tags += ' <span class="tag tag-warn">Não gera NFS-e</span>';
      if (issRetido(descricao)) tags += ' <span class="tag tag-info">ISS retido</span>';

      html += '<div class="ativ">';
      html +=   '<div class="ativ-top">';
      html +=     '<div class="ativ-main">';
      html +=       '<p class="ativ-desc">' + esc(rotuloAtividade(descricao)) + tags + '</p>';
      html +=       '<p class="ativ-meta">' + esc(dadosAtividade.join(' · ')) + '</p>';
      html +=     '</div>';

      html += '<select class="ativ-anexo" data-idx="' + i + '" aria-label="Anexo da atividade ' + (i + 1) + '">';
      html += '<option value="">Selecione</option>';
      ['I', 'II', 'III', 'IV', 'V'].forEach(function (k) {
        html += '<option value="' + k + '"' + (k === anexo ? ' selected' : '') + '>' + ANEXOS_CURTOS[k] + '</option>';
      });
      html += '</select>';
      html +=   '</div>';

      html +=   '<div class="ativ-rates">';

      if (resultado && !resultado.erro) {
        var complemento = '';
        if (resultado.hibrido) {
          complemento = pct(resultado.dentro, 5) + ' no DAS · ' + pct(resultado.fora, 5) + ' IBS/CBS';
        } else {
          complemento = resultado.anexoNome + ' · ' + resultado.faixa + 'ª faixa';
        }

        if (ehMercadoria(descricao)) {
          html += '<div class="ativ-rate nominal-rate is-neutral">' +
            '<span class="rate-cap">Portal</span>' +
            '<strong>' + pct(resultado.nominal, 2) + '</strong>' +
            '<span>não se aplica à NFS-e</span>' +
            '</div>';
        } else {
          html += '<div class="ativ-rate nominal-rate">' +
            '<span class="rate-cap">Portal Contribuinte</span>' +
            '<strong>' + pct(resultado.nominal, 2) + '</strong>' +
            '<button class="btn-portal" data-copiar="' + num(resultado.nominal, 2) + '">Copiar ' + pct(resultado.nominal, 2) + '</button>' +
            '</div>';
        }

        var issPct = resultado.aliquotasTributos.ISS;
        if (issPct != null) {
          var issPartilha = resultado.partilha.ISS;
          var issNota = pct(issPartilha, 1) + ' da efetiva' + (resultado.anexo === 'IV' ? ' · fora do DAS' : '');
          html += '<div class="ativ-rate iss-rate">' +
            '<span class="rate-cap">ISS efetivo</span>' +
            '<strong>' + pct(issPct, 5) + '</strong>' +
            '<span>' + issNota + '</span>' +
            '</div>';
        } else {
          html += '<div class="ativ-rate iss-rate is-neutral">' +
            '<span class="rate-cap">ISS efetivo</span>' +
            '<strong>—</strong>' +
            '<span>sem ISS no anexo</span>' +
            '</div>';
        }

        html += '<div class="ativ-rate efetiva-rate">' +
          '<span class="rate-cap">Efetiva</span>' +
          '<strong>' + pct(resultado.efetiva, 5) + '</strong>' +
          '<span>' + esc(complemento) + '</span>' +
          '<button class="link-copy" data-copiar="' + num(resultado.efetiva, 5) + '">copiar</button>' +
          '</div>';
      } else {
        html += '<div class="ativ-rate is-empty"><span class="rate-cap">Portal</span><strong>—</strong><span>selecione o anexo</span></div>';
        html += '<div class="ativ-rate is-empty"><span class="rate-cap">ISS efetivo</span><strong>—</strong></div>';
        html += '<div class="ativ-rate is-empty"><span class="rate-cap">Efetiva</span><strong>—</strong></div>';
      }

      html +=   '</div>';
      html += '</div>';

      if (resultado && !resultado.erro && /^(III|IV|V)$/.test(resultado.anexo)) {
        html += renderTributosCard(atividade, resultado, descricao, estado.completoPDF);
      }
    });

    html += renderServicoSimulado(d, dadosBase);

    if (estado.hibridoPDF && anoCalc >= 2027) {
      html += '<div class="hibrido-info"><strong>Simples híbrido</strong>A parcela de IBS/CBS mostrada em cada atividade sai do DAS. No regime regular, IBS e CBS são apurados separadamente; o campo da NFS-e deve refletir a carga total.</div>';
    }

    html += '<p class="rodape-nota"><strong>Como usar:</strong> copie o cartão verde (nominal) para o Portal Contribuinte. O <strong>ISS efetivo</strong> é a fatia do ISS na partilha do anexo, calculada sobre a RBT12; no Anexo IV, ele e o INSS/CPP são pagos fora do DAS. A <strong>efetiva</strong> é a carga do DAS no período; no Anexo IV ela não inclui ISS nem INSS/CPP.</p>';

    html += '<div class="acoes-resultado">';
    html +=   '<button class="btn btn-soft" data-acao="imprimir">Imprimir</button>';
    html +=   '<button class="btn btn-soft" data-acao="importar">Importar outro extrato</button>';
    html +=   '<button class="btn btn-soft" data-acao="limpar">Limpar</button>';
    html += '</div>';

    $('resultado').innerHTML = html;
  }

  /* ---------- resultado manual ---------- */

  function renderManual(entrada) {
    var resultado = TABELAS.calcular({
      ano: entrada.ano,
      anexo: entrada.anexo,
      rbt12: entrada.rbt12,
      rbt12p: entrada.rbt12p,
      usouRBT12p: entrada.usouRBT12p,
      primeiraFaixaForcada: entrada.primeiraFaixaForcada,
      hibrido: entrada.hibrido
    });

    if (resultado.erro) { renderErro(resultado.erro); return; }

    var html = '';

    html += '<div class="ratecard">';
    html +=   '<div class="rate-principal">';
    html +=     '<p class="rate-label">Alíquota no Simples Nacional — valor do campo</p>';
    html +=     '<div class="rate-value">' + num(resultado.nominal, 2) + '<small>%</small></div>';
    html +=     '<p class="portal-pill">Use este valor no Portal Contribuinte</p>';
    html +=     '<p class="rate-sub">Nominal da ' + resultado.faixa + 'ª faixa · ' + esc(resultado.anexoNome) + ' · vigência ' + esc(resultado.vigencia) + (resultado.hibrido ? ' · Simples híbrido' : '') + '</p>';
    html +=     '<p class="rate-sub">Alíquota efetiva do período: <b>' + pct(resultado.efetiva, 5) + '</b> — carga real (art. 18, §1º-A, da LC 123/2006), para conferir o DAS.</p>';
    if (resultado.partilha.ISS != null) {
      html +=   '<p class="iss-pill">ISS efetivo: ' + pct(resultado.aliquotasTributos.ISS, 5) + '</p>';
      html +=   '<p class="rate-sub">ISS = alíquota efetiva × ' + pct(resultado.partilha.ISS, 1) + ' da partilha' + (resultado.anexo === 'IV' ? ' — pago fora do DAS.' : '.') + '</p>';
    }
    html +=   '</div>';
    html +=   '<div class="rate-acoes">';
    html +=     '<button class="btn btn-copy btn-copy-destaque" data-copiar="' + num(resultado.nominal, 2) + '">Copiar ' + pct(resultado.nominal, 2) + '</button>';
    html +=     '<button class="btn btn-copy" data-copiar="' + num(resultado.efetiva, 5) + '">Copiar efetiva</button>';
    html +=   '</div>';
    html += '</div>';

    html += '<div class="destaque-portal">' + ICONE_ALERTA_CIRC +
      '<div><strong>O campo pede a alíquota nominal.</strong> Guia do Emissor Público Nacional Web da NFS-e ' +
      '(v. 1.2.1, p. 82 e 84), com base no art. 9º do Decreto 8.264/2014. A efetiva é a carga real do período. ' +
      'Se houver IPI, ST ou monofásico embutido no preço, some uma estimativa ao percentual.</div></div>';

    html += '<div class="meta-grid">';
    html += meta(resultado.primeiraFaixaForcada ? 'Base de enquadramento' : (resultado.usouRBT12p ? 'Base proporcionalizada' : 'Base (RBT12)'), resultado.primeiraFaixaForcada ? '1ª faixa' : moeda(resultado.base), resultado.primeiraFaixaForcada ? 'regra dos 1º e 2º meses de atividade em 2027+' : (resultado.usouRBT12p ? 'início de atividade' : '12 meses de referência'));
    html += meta('Faixa', resultado.faixa + 'ª', 'até ' + moeda(TABELAS.FAIXAS[resultado.faixa - 1]));
    html += meta('Alíquota nominal', pct(resultado.nominal), 'tabela do ' + resultado.anexoNome.toLowerCase());
    html += meta('Parcela a deduzir', moeda(resultado.deduzir), 'da faixa ' + resultado.faixa);
    html += '</div>';

    if (resultado.primeiraFaixaForcada) {
      html += '<div class="formula">Regra de início de atividade: aplica-se a alíquota nominal da 1ª faixa — <b>' + pct(resultado.efetiva, 5) + '</b>.</div>';
    } else {
      html += '<div class="formula">(' + num(resultado.base) + ' × ' + pct(resultado.nominal) + ' − ' + num(resultado.deduzir) + ') ÷ ' + num(resultado.base) + ' = <b>' + pct(resultado.efetiva, 5) + '</b></div>';
    }

    if (entrada.rpa > 0) {
      var baseDas = resultado.hibrido ? resultado.dentro : resultado.efetiva;
      var rotuloDas = resultado.hibrido ? 'DAS estimado (sem IBS/CBS) sobre ' : 'DAS estimado sobre ';
      html += '<div class="das-linha"><span>' + rotuloDas + moeda(entrada.rpa) + '</span><strong>' + moeda(entrada.rpa * baseDas / 100) + '</strong></div>';
    }

    if (resultado.hibrido) {
      html += '<div class="hibrido-info"><strong>Simples híbrido</strong>Do total de ' + pct(resultado.efetiva, 5) + ', ' + pct(resultado.dentro, 5) + ' permanece no DAS e ' + pct(resultado.fora, 5) + ' corresponde à parcela de IBS/CBS recolhida fora. No regime regular, IBS e CBS são apurados separadamente.</div>';
    }

    html += tabelaPartilhaHTML(resultado, entrada.rpa > 0, entrada.rpa, 'Valor estimado', function (chave) {
      return resultado.hibrido && (chave === 'CBS' || chave === 'IBS');
    });

    html += '<p class="rodape-nota"><strong>Partilha:</strong> os percentuais vêm da tabela do ' + esc(resultado.anexoNome) + '. Eles mostram como a alíquota efetiva se distribui entre os tributos.</p>';

    html += '<div class="acoes-resultado"><button class="btn btn-soft" data-acao="limpar-manual">Novo cálculo</button></div>';

    $('resultado').innerHTML = html;
  }

  function atualizar() {
    if (estado.modo === 'pdf') {
      if (estado.dados) renderPDF();
      else renderVazio('Importe o extrato do PGDAS-D para começar.', 'O PDF é lido no seu navegador e não sai do computador.');
    } else if (estado.ultimoManual) {
      renderManual(estado.ultimoManual);
    } else {
      renderVazio('Preencha os dados para calcular.', 'Informe a RBT12 e a atividade. O resultado aparece aqui com a memória de cálculo.');
    }
  }

  /* ---------- leitura do PDF ---------- */

  var pdfjsCarregando = null;

  function carregarPDFJS() {
    if (typeof pdfjsLib !== 'undefined') return Promise.resolve();
    if (pdfjsCarregando) return pdfjsCarregando;
    pdfjsCarregando = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = 'pdf.min.js?v=13';
      script.onload = resolve;
      script.onerror = function () {
        pdfjsCarregando = null;
        reject(new Error('Falha ao carregar o leitor de PDF.'));
      };
      document.head.appendChild(script);
    });
    return pdfjsCarregando;
  }

  async function processarArquivo(arquivo) {
    if (!arquivo) return;
    if (!/\.pdf$/i.test(arquivo.name) && arquivo.type !== 'application/pdf') {
      renderErro('Selecione um arquivo PDF do extrato do PGDAS-D.');
      return;
    }
    if (arquivo.size > 4 * 1024 * 1024) {
      renderErro('O arquivo tem mais de 4 MB. Use o PDF original gerado pelo PGDAS-D.');
      return;
    }

    estado.modo = 'pdf';
    ativarAba('pdf');
    renderCarregando(arquivo.name);

    try {
      await carregarPDFJS();
      var texto = await PGDAS.extrairPDF(arquivo);
      var dados = PGDAS.parseTexto(texto);

      if (dados.erro) { estado.hibridoPDF = false; estado.anoCalculo = null; renderErro(dados.erro); return; }

      estado.dados = dados;
      estado.anexos = {};
      estado.hibridoPDF = false;
      estado.anoCalculo = null;
      renderPDF();
    } catch (erro) {
      console.error(erro);
      renderErro('Não foi possível ler este PDF. Confirme se é o extrato digital do PGDAS-D (texto selecionável) e tente novamente.');
    } finally {
      $('arquivo').value = '';
    }
  }

  /* ---------- navegação e formulário ---------- */

  function ativarAba(modo) {
    estado.modo = modo;
    document.querySelectorAll('.tab').forEach(function (tab) {
      var ativo = tab.dataset.tab === modo;
      tab.classList.toggle('is-active', ativo);
      tab.setAttribute('aria-selected', ativo ? 'true' : 'false');
      tab.tabIndex = ativo ? 0 : -1;
    });
    $('painel-pdf').hidden = modo !== 'pdf';
    $('painel-manual').hidden = modo !== 'manual';
  }

  /* Navegação por setas nas abas (padrão ARIA tabs): ←/→, Home e End. */
  function configurarTabsTeclado() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
    var lista = tabs[0] && tabs[0].parentElement;
    if (!lista) return;
    lista.addEventListener('keydown', function (evento) {
      var atual = tabs.indexOf(document.activeElement);
      if (atual < 0) return;
      var destino = null;
      if (evento.key === 'ArrowRight' || evento.key === 'ArrowLeft') {
        var passo = evento.key === 'ArrowRight' ? 1 : -1;
        destino = (atual + passo + tabs.length) % tabs.length;
      } else if (evento.key === 'Home') {
        destino = 0;
      } else if (evento.key === 'End') {
        destino = tabs.length - 1;
      }
      if (destino === null) return;
      evento.preventDefault();
      var alvo = tabs[destino];
      ativarAba(alvo.dataset.tab);
      alvo.focus();
    });
  }

  /* Menu de navegação do celular: popover nativo + links que fecham o menu. */
  function configurarMenuMobile() {
    var botao = $('menu-button');
    var menu = $('menu-mobile');
    if (!botao || !menu) return;

    function sincronizar() {
      botao.setAttribute('aria-expanded', menu.matches(':popover-open') ? 'true' : 'false');
    }

    menu.addEventListener('toggle', sincronizar);
    menu.addEventListener('click', function (evento) {
      if (!evento.target.closest('a')) return;
      if (menu.matches(':popover-open') && typeof menu.hidePopover === 'function') menu.hidePopover();
    });
  }

  function marcarCampoInvalido(campo, mensagemEl) {
    campo.setAttribute('aria-invalid', 'true');
    campo.setAttribute('aria-describedby', mensagemEl.id);
  }

  function limparErrosFormulario(mensagemEl) {
    document.querySelectorAll('#form-manual [aria-invalid="true"]').forEach(function (campo) {
      campo.removeAttribute('aria-invalid');
      if (campo.getAttribute('aria-describedby') === mensagemEl.id) campo.removeAttribute('aria-describedby');
    });
  }

  function configurarFormulario() {
    var atividade = $('atividade');
    var campoFator = $('campo-fator');
    var campoHibrido = $('campo-hibrido');
    var campoInicio = $('campo-mes-atividade');
    var inicioCheck = $('inicio-atividade');
    var mesAtividade = $('mes-atividade');
    var helpInicio = $('inicio-help');
    var campoHistorico = $('campo-receitas-historicas');
    var receitasHistoricas = $('receitas-historicas');
    var helpHistorico = $('historico-help');
    var helpFator = $('fator-help');

    function atualizarCampos() {
      var fator = atividade.value === 'R';
      campoFator.hidden = !fator;

      if (fator) {
        var valor = valorInput($('fator').value);
        if (valor > 0 && valor <= 1) valor = valor * 100;
        helpFator.textContent = valor > 0
          ? (valor >= 28 ? 'Fator R ' + pct(valor, 0) + ' ≥ 28% → Anexo III.' : 'Fator R ' + pct(valor, 0) + ' < 28% → Anexo V.')
          : 'Fator R ≥ 28% → Anexo III · abaixo de 28% → Anexo V.';
      }

      var hibrido = Number($('ano').value) >= 2027;
      campoHibrido.hidden = !hibrido;
      if (!hibrido) $('hibrido').checked = false;
      campoInicio.hidden = !inicioCheck.checked;
      var anoApuracao = Number($('ano').value);
      var mes = Number(mesAtividade.value);
      var mesesHistorico = anoApuracao <= 2026 ? mes - 1 : mes - 2;
      var precisaHistorico = inicioCheck.checked && (anoApuracao <= 2026
        ? mes >= 2 && mes <= 12
        : mes >= 3 && mes <= 13);
      campoHistorico.hidden = !precisaHistorico;
      if (inicioCheck.checked) {
        if (anoApuracao <= 2026) {
          helpInicio.textContent = mes === 1
            ? '1º mês: RBT12p = receita do PA × 12 (preencha a receita do mês ou informe a RBT12p).'
            : (mes <= 12 ? '2º ao 12º mês: informe a RBT12p do PGDAS-D, calculada pela média dos meses anteriores × 12.' : '13º mês ou posterior: use a RBT12 normal.');
        } else {
          helpInicio.textContent = mes <= 2
            ? '1º e 2º mês: aplica-se a alíquota da 1ª faixa.'
            : (mes <= 13 ? '3º ao 13º mês: informe a base do PGDAS-D, pela média dos meses antecedentes ao mês anterior × 12.' : '14º mês ou posterior: use a RBT12 normal (12 meses antecedentes ao mês anterior ao PA).');
        }
      }
      if (precisaHistorico) {
        helpHistorico.textContent = 'Opcional: informe exatamente ' + mesesHistorico + ' valor(es), do 1º ao ' + mesesHistorico + 'º mês de atividade, incluindo 0,00 nos meses sem receita. A média será multiplicada por 12. Se preferir, deixe em branco e informe a RBT12p acima.';
      }
    }

    atividade.addEventListener('change', atualizarCampos);
    $('ano').addEventListener('change', atualizarCampos);
    $('fator').addEventListener('input', atualizarCampos);
    inicioCheck.addEventListener('change', atualizarCampos);
    mesAtividade.addEventListener('change', atualizarCampos);
    atualizarCampos();

    $('form-manual').addEventListener('submit', function (evento) {
      evento.preventDefault();
      var erroEl = $('form-erro');
      limparErrosFormulario(erroEl);
      erroEl.hidden = true;

      var ano = Number($('ano').value);
      var base = $('atividade').value;
      var rbt12 = valorInput($('rbt12').value);
      var rbt12p = valorInput($('rbt12p').value);
      var rpa = valorInput($('rpa').value);
      var fator = valorInput($('fator').value);
      if (fator > 0 && fator <= 1) fator = fator * 100;
      var inicio = inicioCheck.checked;
      var mesInicio = inicio ? Number(mesAtividade.value) : null;
      var primeiraFaixaForcada = inicio && ano >= 2027 && mesInicio <= 2;
      var baseProporcional = rbt12p;
      var historicoTexto = $('receitas-historicas').value;
      var erroHistorico = null;

      if (inicio && ano <= 2026 && mesInicio === 1 && !(baseProporcional > 0) && rpa > 0) {
        baseProporcional = rpa * 12;
      }

      function falhar(mensagem, campo) {
        erroEl.textContent = mensagem;
        erroEl.hidden = false;
        if (campo) {
          marcarCampoInvalido(campo, erroEl);
          campo.focus();
        } else {
          erroEl.focus();
        }
        renderErro(mensagem);
      }

      var precisaHistorico = inicio && (ano <= 2026
        ? mesInicio >= 2 && mesInicio <= 12
        : mesInicio >= 3 && mesInicio <= 13);
      if (precisaHistorico && historicoTexto.trim()) {
        var lista = listaReceitas(historicoTexto);
        var mesesHistorico = ano <= 2026 ? mesInicio - 1 : mesInicio - 2;
        if (lista.erro) {
          erroHistorico = lista.erro;
        } else if (lista.valores.length !== mesesHistorico) {
          erroHistorico = 'Informe exatamente ' + mesesHistorico + ' valores mensais anteriores ou use a RBT12p do PGDAS-D.';
        } else {
          baseProporcional = TABELAS.rbt12pDaMedia(lista.valores);
        }
      }
      if (erroHistorico) { falhar(erroHistorico, $('receitas-historicas')); return; }

      var precisaRBT12 = !inicio || (ano <= 2026 ? mesInicio >= 13 : mesInicio >= 14);
      var precisaBaseProporcional = inicio && (ano <= 2026 ? mesInicio <= 12 && !(mesInicio === 1 && baseProporcional > 0) : mesInicio >= 3 && mesInicio <= 13);
      if (precisaRBT12 && rbt12 <= 0) { falhar('Informe a RBT12 normal do período.', $('rbt12')); return; }
      if (precisaBaseProporcional && baseProporcional <= 0) { falhar('Informe a base proporcionalizada (RBT12p) indicada pelo PGDAS-D para este mês.', $('receitas-historicas').value.trim() ? $('receitas-historicas') : $('rbt12p')); return; }
      if (!inicio && rbt12 <= 0) { falhar('Informe a RBT12 — a receita bruta de referência para o cálculo.', $('rbt12')); return; }
      if (base === 'R' && fator <= 0) { falhar('Informe o Fator R para definir entre Anexo III e Anexo V.', $('fator')); return; }

      var anexo = base === 'R' ? (fator >= 28 ? 'III' : 'V') : base;

      estado.ultimoManual = {
        ano: ano,
        anexo: anexo,
        anexoBase: base,
        rbt12: precisaRBT12 ? rbt12 : 0,
        rbt12p: precisaBaseProporcional || (inicio && ano <= 2026 && mesInicio === 1) ? baseProporcional : 0,
        usouRBT12p: precisaBaseProporcional || (inicio && ano <= 2026 && mesInicio === 1),
        primeiraFaixaForcada: primeiraFaixaForcada,
        inicioAtividade: inicio,
        mesAtividade: mesInicio,
        rpa: rpa,
        fator: fator,
        hibrido: $('hibrido').checked
      };

      renderManual(estado.ultimoManual);
    });
  }

  function copiarTexto(texto, botao) {
    function feedback() {
      var original = botao.textContent;
      botao.textContent = 'Copiado';
      setTimeout(function () { botao.textContent = original; }, 1500);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(feedback).catch(function () { fallback(); });
    } else {
      fallback();
    }

    function fallback() {
      var campo = document.createElement('textarea');
      campo.value = texto;
      campo.setAttribute('readonly', '');
      campo.style.position = 'fixed';
      campo.style.opacity = '0';
      document.body.appendChild(campo);
      campo.select();
      try { document.execCommand('copy'); feedback(); } catch (e) { /* sem cópia automática */ }
      document.body.removeChild(campo);
    }
  }

  function iniciar() {
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        ativarAba(tab.dataset.tab);
        atualizar();
      });
    });
    configurarTabsTeclado();
    configurarMenuMobile();

    var dropzone = $('dropzone');
    var arquivo = $('arquivo');

    dropzone.addEventListener('keydown', function (evento) {
      if (evento.key === 'Enter' || evento.key === ' ') {
        evento.preventDefault();
        arquivo.click();
      }
    });

    arquivo.addEventListener('change', function () {
      processarArquivo(arquivo.files && arquivo.files[0]);
    });

    ['dragenter', 'dragover'].forEach(function (nome) {
      dropzone.addEventListener(nome, function (evento) {
        evento.preventDefault();
        dropzone.classList.add('is-drag');
      });
    });

    ['dragleave', 'dragend'].forEach(function (nome) {
      dropzone.addEventListener(nome, function () { dropzone.classList.remove('is-drag'); });
    });

    dropzone.addEventListener('drop', function (evento) {
      evento.preventDefault();
      dropzone.classList.remove('is-drag');
      var lista = evento.dataTransfer && evento.dataTransfer.files;
      processarArquivo(lista && lista[0]);
    });

    document.addEventListener('dragover', function (evento) { evento.preventDefault(); });
    document.addEventListener('drop', function (evento) { evento.preventDefault(); });

    configurarFormulario();

    $('resultado').addEventListener('click', function (evento) {
      var abaAno = evento.target.closest('.tab-ano');
      if (!abaAno) return;
      estado.anoCalculo = Number(abaAno.dataset.ano);
      renderPDF();
      var nova = $('resultado').querySelector('.tab-ano.is-active');
      if (nova) nova.focus();
    });

    $('resultado').addEventListener('change', function (evento) {
      if (evento.target.classList.contains('ativ-anexo')) {
        estado.anexos[Number(evento.target.dataset.idx)] = evento.target.value;
        renderPDF();
      }
      if (evento.target.id === 'hibrido-pdf') {
        estado.hibridoPDF = evento.target.checked;
        renderPDF();
      }
      if (evento.target.id === 'completo-pdf') {
        estado.completoPDF = evento.target.checked;
        renderPDF();
      }
    });

    document.addEventListener('click', function (evento) {
      var copiar = evento.target.closest('[data-copiar]');
      if (copiar) {
        copiarTexto(copiar.getAttribute('data-copiar'), copiar);
        return;
      }

      var acao = evento.target.closest('[data-acao]');
      if (!acao) return;

      var nome = acao.getAttribute('data-acao');
      if (nome === 'importar') {
        $('arquivo').click();
      } else if (nome === 'imprimir') {
        window.print();
      } else if (nome === 'limpar') {
        estado.dados = null;
        estado.anexos = {};
        estado.hibridoPDF = false;
        estado.completoPDF = false;
        estado.anoCalculo = null;
        renderVazio('Importe o extrato do PGDAS-D para começar.', 'O PDF é lido no seu navegador e não sai do computador.');
      } else if (nome === 'limpar-manual') {
        estado.ultimoManual = null;
        $('form-manual').reset();
        $('form-erro').hidden = true;
        $('campo-fator').hidden = true;
        $('campo-hibrido').hidden = true;
        $('campo-mes-atividade').hidden = true;
        $('campo-receitas-historicas').hidden = true;
        renderVazio('Preencha os dados para calcular.', 'Informe a RBT12 e a atividade. O resultado aparece aqui com a memória de cálculo.');
      }
    });
  }

  var tituloOriginal = document.title;

  function nomeDoRelatorio() {
    var hoje = new Date();
    var dia = ('0' + hoje.getDate()).slice(-2);
    var mes = ('0' + (hoje.getMonth() + 1)).slice(-2);
    var tipo = (estado.modo === 'pdf' && estado.completoPDF) ? 'completo' : 'compacto';
    return 'Relatório ' + tipo + ' - ' + dia + '-' + mes + '-' + hoje.getFullYear();
  }

  window.addEventListener('beforeprint', function () {
    document.title = nomeDoRelatorio();
  });
  window.addEventListener('afterprint', function () {
    document.title = tituloOriginal;
  });

  document.addEventListener('DOMContentLoaded', iniciar);
})();
