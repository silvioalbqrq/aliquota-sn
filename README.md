# Alíquota Simples

Calculadora estática de alíquotas do Simples Nacional para a emissão de NFS-e.
Mostra, por atividade, três números lado a lado:

- **alíquota nominal** (cartão principal, com botão de cópia) — a da faixa, que é
  o valor do campo **“Alíquota no Simples Nacional”**. O Guia do Emissor Público
  Nacional Web da NFS-e (v. 1.2.1, p. 82 e 84) manda informar “a alíquota nominal
  a qual está sujeita”, com base no art. 9º do Decreto 8.264/2014;
- **ISS efetivo** — a fatia do ISS na partilha do anexo (Anexos III, IV e V),
  aplicada sobre a alíquota efetiva: `efetiva × % do ISS na partilha`. No Anexo IV
  o ISS é pago fora do DAS, junto com o INSS/CPP; nos Anexos III e V, dentro;
- **alíquota efetiva** — `(RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12`
  (art. 18, §1º-A da LC 123/2006), a carga real do período.

O art. 9º do Decreto 8.264/2014 também manda somar ao percentual uma estimativa de
IPI, substituição tributária e incidência monofásica eventualmente embutida no
preço. A ferramenta sinaliza quando a atividade tem essas incidências, mas não
estima o adicional.

## Como rodar

Não há build nem backend. Basta servir a pasta como arquivos estáticos:

```bash
python -m http.server 8765
```

Abra <http://localhost:8765>.

Abrir `index.html` direto pelo `file://` pode impedir o PDF.js de carregar o
worker; por isso o servidor local é o caminho recomendado.

## O que faz

- **Importar PGDAS-D:** lê o extrato digital em PDF no próprio navegador
  (PDF.js), extrai RBT12, RBT12p, receita do PA, Fator R, atividades e DAS.
  Nenhum arquivo é enviado a servidor.
- **Cálculo manual:** aceita ano, atividade/anexo, RBT12, RBT12p ou receitas
  mensais anteriores, receita do PA, Fator R, mês de atividade e Simples híbrido.
- Mostra a alíquota **por atividade**, com o anexo editável quando a descrição
  do extrato não basta, e sinaliza o que não gera NFS-e (mercadoria) e o que tem
  ISS retido.
- A alíquota nominal aparece em cartão verde marcado “Portal Contribuinte”, com
  botão de cópia — é o valor que vai no campo “Alíquota no Simples Nacional”. Em
  atividades de comércio (que não geram NFS-e), o cartão fica neutro e sem botão.
- A alíquota efetiva do ISS aparece em cartão azul, com o mesmo destaque, calculada
  pela partilha do anexo (Anexos III, IV e V). Anexos I e II não têm ISS e mostram
  o cartão neutro.
- Exibe o DAS total de cada atividade no extrato, sem comparar com o cálculo, e
  avisa quando o extrato importado é de um PA anterior ao último disponível.
- Exibe a memória de cálculo e a partilha por tributo. Na 5ª faixa do Anexo III,
  limita o ISS efetivo a 5% e redistribui a diferença entre os demais tributos.
- Botões para copiar a alíquota nominal (valor do campo, ex.: `13,50`) e a
  efetiva (ex.: `10,23467`), já formatadas.
- **Simulação de serviço:** quando o extrato importado não tem nenhuma atividade
  nos Anexos III, IV ou V, mostra nominal, ISS efetivo e efetiva desses três
  anexos sobre a mesma base, para o caso de a empresa passar a emitir NFS-e.
- **Impressão:** o título do documento vira `Relatório compacto - DD-MM-AAAA` ou
  `Relatório completo - DD-MM-AAAA`, que é o nome sugerido ao salvar em PDF.

## Períodos suportados

| Período de apuração | Tabela |
| --- | --- |
| Até 2026 | LC 123/2006, Anexos I a V |
| Jan. e fev./2027 | Tributos atuais até 28/02/2027; DAS pela tributação em vigor em 31/12/2026 (Anexos I a V da Resolução CGSN nº 140/2018), sem parcela de IBS/CBS — Resolução CGSN nº 200/2026 |
| A partir de 01/03/2027 (2027 e 2028) | Cobrança de CBS/IBS; Resolução CGSN 196/2026, com CBS e IBS na partilha |
| 2029 em diante | Ainda não incluído — a ferramenta mostra um aviso |

Em 2027–2028, o modo **Simples híbrido** separa a parcela que permanece no DAS
da parcela de IBS/CBS recolhida fora. O valor do campo segue a alíquota nominal
da faixa; a tela mostra também a carga total e a parcela que fica no DAS.

Atualizado em 30/12/2026: em janeiro e fevereiro de 2027 valem os tributos
atuais, até 28/02/2027; a cobrança de CBS/IBS começa só em 01/03/2027. No
Simples puro (sem regime regular de IBS/CBS), não há destaque obrigatório de
CBS/IBS até 28/02/2027. A Resolução CGSN nº 200/2026 suspende de 01/01 a
28/02/2027 os dispositivos de IBS/CBS das Resoluções CGSN nº 186, 190, 196 e
199/2026: o DAS de janeiro e fevereiro de 2027 é apurado pela tributação em
vigor em 31/12/2026 (Anexos I a V da Resolução CGSN nº 140/2018), sem
apuração nem parcela de IBS/CBS nesse bimestre; a virada ocorre em
01/03/2027. As alíquotas de CBS de 10,4% e
IBS de 0,1% para 2027 (Resolução do Senado nº 61/2026) não são a alíquota do
DAS no Simples puro.

O início de atividade segue períodos diferentes: até 2026, a base proporcionalizada
é usada até o 12º mês e a RBT12 normal a partir do 13º; em 2027–2028, aplica-se
a primeira faixa nos dois primeiros meses, a base proporcionalizada do 3º ao 13º
mês e a RBT12 normal a partir do 14º. No cálculo manual, informe a base conforme
o PGDAS-D ou informe as receitas mensais anteriores para a ferramenta calcular
a média e anualizá-la. Para o primeiro mês de 2026, a receita do PA é anualizada.

## Limitações

- Só lê extratos **digitais** (texto selecionável), até 4 MB.
- O histórico mensal é digitado pelo usuário; a ferramenta não importa livros ou
  arquivos contábeis para reconstruir as receitas.
- A alíquota nominal é a da faixa, antes de qualquer adicional de IPI, ST ou
  monofásico embutido no preço — o art. 9º do Decreto 8.264/2014 manda somar esse
  adicional, e a ferramenta não o estima.
- A alíquota efetiva é a carga do anexo, antes de exclusões de ICMS ST,
  monofásico e retenção de ISS; o relatório não calcula o DAS efetivamente
  cobrado.
- O ISS efetivo segue a partilha da faixa do anexo escolhido. No Anexo IV ele é
  recolhido fora do DAS, assim como o INSS/CPP; se o extrato indicar ISS retido,
  o valor não entra no DAS daquela atividade.
- As alíquotas mudam a cada apuração, porque a RBT12 muda. Reimporte o extrato
  do PA mais recente antes de emitir.
- Ferramenta de apoio. Não substitui o extrato oficial nem a orientação de um
  contador.

## Testes

```bash
node teste.js
```

Os testes cobrem os extratos de exemplo em `test-data/` (anonimizados), a
integridade das tabelas (partilha somando 100%), início de atividade, teto de ISS
no Anexo III, Simples híbrido e limites de faixa. Se um extrato de exemplo faltar,
o teste falha em vez de pular.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `index.html` | Estrutura da página |
| `styles.css` | Estilo e responsividade |
| `app.js` | Interface, formulário, importação e cópia |
| `parser.js` | Leitura do texto do PDF e extração dos dados |
| `tabelas.js` | Tabelas 2026/2027–2028 e motor de cálculo |
| `teste.js` | Testes de regressão |
| `test-data/` | Extratos de exemplo anonimizados usados nos testes |
| `pdf.min.js`, `pdf.worker.min.js` | PDF.js, carregado só ao importar um PDF |
