/* Teste de regressão do parser e do cálculo. Rode com: node teste.js */
const fs = require('fs');
const path = require('path');
const TAB = require('./tabelas.js');
const PGDAS = require('./parser.js');

const DIR = process.env.PDFTEXT || path.join(__dirname, 'test-data');

const casos = [
  { arquivo: 'extrato-anexo-iv.txt', pa: '09/2026', rbt12: 228201.99, anexo: 'IV', taxa: 5.4505, cnpj: '00.000.000/0001-00' },
  { arquivo: 'extrato-anexo-i-iii.txt', pa: '09/2026', rbt12: 654118.4, anexo: 'I', taxa: 7.3811, cnpj: '11.111.111/0001-11' },
  { arquivo: 'extrato-anexo-i-iii.txt', pa: '09/2026', rbt12: 654118.4, anexo: 'III', taxa: 10.8032 }
];

let falhas = 0;

function ok(condicao, mensagem) {
  if (condicao) {
    console.log('ok   ' + mensagem);
  } else {
    falhas++;
    console.error('FALHA ' + mensagem);
  }
}

function perto(a, b, tolerancia) {
  return Math.abs(a - b) <= tolerancia;
}

const casosDisponiveis = casos.filter(function (caso) {
  return fs.existsSync(path.join(DIR, caso.arquivo));
});

console.log('\n== Parser + cálculo nos extratos de exemplo ==');
const faltando = casos.filter(function (caso) {
  return !fs.existsSync(path.join(DIR, caso.arquivo));
});
if (!casosDisponiveis.length) {
  ok(false, 'nenhum extrato de exemplo em ' + DIR + '; os testes do parser não podem ser ignorados');
} else if (faltando.length) {
  ok(false, 'extratos ausentes em ' + DIR + ': ' + faltando.map(function (c) { return c.arquivo; }).join(', '));
}
casosDisponiveis.forEach(function (caso) {
  const texto = fs.readFileSync(path.join(DIR, caso.arquivo), 'utf8');
  const dados = PGDAS.parseTexto(texto);

  if (dados.erro) {
    ok(false, caso.arquivo + ': ' + dados.erro);
    return;
  }

  ok(dados.pa === caso.pa, caso.arquivo + ' PA = ' + caso.pa + ' (lido: ' + dados.pa + ')');
  ok(perto(dados.rbt12, caso.rbt12, 0.005), caso.arquivo + ' RBT12 = ' + caso.rbt12 + ' (lido: ' + dados.rbt12 + ')');
  if (caso.base) ok(perto(dados.rbt12p, caso.base, 0.005), caso.arquivo + ' RBT12p = ' + caso.base + ' (lido: ' + dados.rbt12p + ')');
  if (caso.fatorR) ok(perto(dados.fatorR, caso.fatorR, 0.0001), caso.arquivo + ' Fator R = ' + caso.fatorR + ' (lido: ' + dados.fatorR + ')');
  if (caso.cnpj) ok(dados.cnpj === caso.cnpj, caso.arquivo + ' CNPJ = ' + caso.cnpj + ' (lido: ' + dados.cnpj + ')');

  const atividade = dados.atividades.find(function (a) { return a.anexo === caso.anexo; });
  if (!atividade) {
    ok(false, caso.arquivo + ' atividade do ' + caso.anexo + ' não encontrada');
    return;
  }

  const resultado = TAB.calcular({
    ano: dados.ano,
    anexo: atividade.anexo,
    rbt12: dados.rbt12,
    rbt12p: dados.rbt12p
  });

  ok(!resultado.erro, caso.arquivo + ' cálculo sem erro');
  if (resultado.erro) return;

  ok(perto(resultado.efetiva, caso.taxa, 0.01),
    caso.arquivo + ' ' + caso.anexo + ' efetiva = ' + caso.taxa + '% (calculado: ' + resultado.efetiva.toFixed(4) + '%)');
});

const textoSintetico = [
  'Extrato do Simples Nacional',
  'CNPJ Estabelecimento: 12.345.678/0001-99',
  'Nome Empresarial: Empresa Teste Data de Abertura: 10/01/2026',
  'Período de Apuração (PA): 02/2026',
  'Receita Bruta do PA (RPA): R$ 5.000,00',
  '(RBT12): R$ 0,00',
  '(RBT12p): R$ 60.000,00',
  'Valor do Débito por Tributo para a Atividade (R$):',
  'Revenda de mercadorias',
  'Receita Bruta Informada: R$ 5.000,00',
  'Informações por Estabelecimento'
].join('\n');
const parseSintetico = PGDAS.parseTexto(textoSintetico);
ok(!parseSintetico.erro && parseSintetico.dataAbertura === '10/01/2026' && parseSintetico.mes === 2,
  'parser extrai data de abertura e período para identificar mês de atividade');

const textoRBT12pAntesDoRotulo = [
  'Extrato do Simples Nacional',
  'CNPJ Básico: 66.607.247',
  'Nome Empresarial: Empresa Teste',
  'Data de Abertura: 05/05/2026',
  'Período de Apuração (PA): 09/2026',
  'Receita Bruta do PA (RPA) - Competência 6.184,79 0,00 6.184,79',
  'Receita bruta acumulada nos doze meses anteriores ao PA',
  '42.197,82 0,00 42.197,82',
  '(RBT12)',
  'Receita bruta acumulada nos doze meses anteriores ao PA',
  '126.593,46 0,00 126.593,46',
  'proporcionalizada (RBT12p)',
  'Receita bruta acumulada no ano-calendário corrente (RBA) 48.382,61 0,00 48.382,61',
  'Valor do Débito por Tributo para a Atividade (R$):',
  'Prestação de serviços',
  'Receita Bruta Informada: R$ 6.184,79'
].join('\n');
const parseRBT12pAntes = PGDAS.parseTexto(textoRBT12pAntesDoRotulo);
ok(parseRBT12pAntes.rbt12 === 42197.82 && parseRBT12pAntes.rbt12p === 126593.46,
  'parser lê RBT12p quando o valor vem na linha acima do rótulo (lido: ' + parseRBT12pAntes.rbt12 + ' / ' + parseRBT12pAntes.rbt12p + ')');

const parseRBT12pVazia = PGDAS.parseTexto(textoRBT12pAntesDoRotulo.replace('126.593,46 0,00 126.593,46\n', ''));
ok(parseRBT12pVazia.rbt12p === null,
  'RBT12p vazia no extrato não reaproveita a RBT12 (lido: ' + parseRBT12pVazia.rbt12p + ')');

const textoDAS = [
  'Extrato do Simples Nacional',
  'Período de Apuração (PA): 09/2026',
  'Valor do Débito por Tributo para a Atividade (R$):',
  'Prestação de Serviços - Sujeitos ao fator "r"',
  'Receita Bruta Informada: R$ 2.519,80',
  'IRPJ CSLL COFINS PIS/Pasep INSS/CPP ICMS IPI ISS Total',
  '6,05 5,29 19,38 4,20 65,62 0,00 0,00 50,65 151,19',
  'Informações por Estabelecimento'
].join('\n');
const parseDAS = PGDAS.parseTexto(textoDAS);
ok(parseDAS.atividades.length === 1 && parseDAS.atividades[0].totalDAS === 151.19,
  'parser lê o Total do DAS (9ª coluna), e não o ISS (lido: ' + (parseDAS.atividades[0] || {}).totalDAS + ')');

console.log('\n== Integridade das tabelas (partilha soma 100%) ==');
[2026, 2027].forEach(function (ano) {
  const tabelas = TAB.tabelasDoAno(ano);
  Object.keys(tabelas).forEach(function (anexo) {
    tabelas[anexo].forEach(function (faixa, i) {
      const soma = Object.keys(faixa.partilha).reduce(function (s, k) { return s + faixa.partilha[k]; }, 0);
      ok(perto(soma, 100, 0.001), ano + ' Anexo ' + anexo + ' faixa ' + (i + 1) + ' soma ' + soma + '%');
    });
  });
});

console.log('\n== Simples híbrido 2027 ==');
const hib = TAB.calcular({ ano: 2027, anexo: 'III', rbt12: 540220.74, hibrido: true });
ok(perto(hib.efetiva, 10.2347, 0.001), 'efetiva cheia 2027 = ' + hib.efetiva.toFixed(4) + '%');
ok(perto(hib.fora, hib.efetiva * (16.41 + 0.19) / 100, 0.0001), 'parcela CBS+IBS fora do DAS = ' + hib.fora.toFixed(4) + '%');
ok(perto(hib.dentro, hib.efetiva - hib.fora, 0.0001), 'parcela no DAS = ' + hib.dentro.toFixed(4) + '%');

console.log('\n== Simulação de serviço sobre a base do extrato ==');
const simulacao = { III: [13.5, 2.89031, 8.89326], IV: [10.2, 2.78259, 6.95648], V: [19.5, 3.21377, 16.91459] };
Object.keys(simulacao).forEach(function (anexo) {
  const r = TAB.calcular({ ano: 2026, anexo: anexo, rbt12: 382917.43 });
  const esperado = simulacao[anexo];
  ok(perto(r.nominal, esperado[0], 0.005) &&
    perto(r.aliquotasTributos.ISS, esperado[1], 0.00001) &&
    perto(r.efetiva, esperado[2], 0.00001),
    'Anexo ' + anexo + ' na base R$ 382.917,43: ' + esperado.join('% / ') + '%');
});

console.log('\n== Início de atividade ==');
const inicio2027Mes3 = TAB.baseDoExtrato({
  dataAbertura: '10/11/2026', ano: 2027, mes: 1, rbt12: 50000, rbt12p: 300000, rpa: 9000
});
ok(inicio2027Mes3.rbt12p === 300000 && inicio2027Mes3.rbt12 === 0 && inicio2027Mes3.usouRBT12p,
  '2027: meses 3 a 13 usam a RBT12p mesmo com RBT12 preenchida');
const inicio2027Mes2 = TAB.baseDoExtrato({
  dataAbertura: '10/12/2026', ano: 2027, mes: 1, rbt12: 50000, rbt12p: 300000, rpa: 9000
});
ok(inicio2027Mes2.primeiraFaixaForcada === true, '2027: meses 1 e 2 usam a primeira faixa');
const primeira2027 = TAB.calcular({ ano: 2027, anexo: 'III', primeiraFaixaForcada: true });
ok(!primeira2027.erro && primeira2027.faixa === 1 && perto(primeira2027.efetiva, 6, 0.0001),
  '2027: primeira faixa forçada sem RBT12 nos meses 1 e 2');
const rbt12p2026 = TAB.calcular({ ano: 2026, anexo: 'I', rbt12: 0, rbt12p: 108000, usouRBT12p: true });
ok(!rbt12p2026.erro && rbt12p2026.faixa === 1 && rbt12p2026.usouRBT12p,
  '2026: usa base anualizada/proporcionalizada RBT12p');
const rbt12p2027 = TAB.calcular({ ano: 2027, anexo: 'III', rbt12: 0, rbt12p: 120000, usouRBT12p: true });
ok(!rbt12p2027.erro && rbt12p2027.faixa === 1,
  '2027: usa a base do PGDAS-D entre os meses 3 e 13');
ok(perto(TAB.rbt12pDaMedia([10000]), 120000, 0.001), 'um mês de receita é anualizado por 12');
ok(perto(TAB.rbt12pDaMedia([10000, 20000]), 180000, 0.001), 'média de vários meses é anualizada por 12');
ok(TAB.rbt12pDaMedia([]) === null, 'lista vazia não gera base proporcionalizada');

console.log('\n== Limite de ISS no Anexo III ==');
const issLimitado = TAB.calcular({ ano: 2027, anexo: 'III', rbt12: 3600000, hibrido: true });
const issLimitado2026 = TAB.calcular({ ano: 2026, anexo: 'III', rbt12: 3600000 });
const somaTributos = Object.keys(issLimitado.aliquotasTributos).reduce(function (soma, tributo) {
  return soma + issLimitado.aliquotasTributos[tributo];
}, 0);
ok(perto(issLimitado.aliquotasTributos.ISS, 5, 0.0001), 'ISS efetivo limitado a 5%');
ok(perto(issLimitado2026.aliquotasTributos.ISS, 5, 0.0001), 'ISS efetivo limitado a 5% também na tabela até 2026');
ok(perto(somaTributos, issLimitado.efetiva, 0.0001), 'redistribuição mantém a soma igual à alíquota efetiva total');
ok(perto(Object.keys(issLimitado.partilha).reduce(function (soma, tributo) { return soma + issLimitado.partilha[tributo]; }, 0), 100, 0.001),
  'partilha após redistribuição soma 100%');
ok(perto(issLimitado.fora, (issLimitado.aliquotasTributos.CBS || 0) + (issLimitado.aliquotasTributos.IBS || 0), 0.0001),
  'híbrido deduz CBS e IBS após aplicar o teto de ISS');

console.log('\n== Limites de faixa ==');
ok(TAB.calcular({ ano: 2026, anexo: 'I', rbt12: 180000 }).faixa === 1, 'R$ 180.000,00 = faixa 1');
ok(TAB.calcular({ ano: 2026, anexo: 'I', rbt12: 180000.01 }).faixa === 2, 'R$ 180.000,01 = faixa 2');
ok(TAB.calcular({ ano: 2026, anexo: 'I', rbt12: 4800000 }).faixa === 6, 'R$ 4.800.000,00 = faixa 6');
ok(!!TAB.calcular({ ano: 2026, anexo: 'I', rbt12: 4800000.01 }).erro, 'acima de R$ 4.800.000,00 = fora do Simples');

console.log('\n' + (falhas ? falhas + ' falha(s).' : 'Todos os testes passaram.'));
process.exit(falhas ? 1 : 0);
