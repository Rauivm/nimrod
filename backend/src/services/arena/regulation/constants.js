export const REGULATION_RULES='NIMROD-ARENA-1';
export const REGULATION_ENGINE='arena-regulation-1.0.0';
export const REGULATION_VERSION='1.0.0';
export const REGULATION_CLASSES=['barbarian','bard','cleric','druid','fighter','monk','paladin','ranger','rogue','sorcerer','warlock','wizard'];
export const REGULATION_DAMAGE=Object.freeze(JSON.parse(readFileSync(new URL('./balance-v1.json',import.meta.url),'utf8')));
if(Object.keys(REGULATION_DAMAGE).length!==12||REGULATION_CLASSES.some(id=>!Array.isArray(REGULATION_DAMAGE[id])||REGULATION_DAMAGE[id].length!==4||REGULATION_DAMAGE[id].some(n=>!Number.isFinite(n)||n<.25||n>4)))throw Error('Invalid versioned balance table');
export const regulationTier=level=>level<=4?0:level<=10?1:level<=16?2:3;
export const REGULATION_AC={barbarian:16,bard:16,cleric:17,druid:17,fighter:18,monk:16,paladin:18,ranger:16,rogue:16,sorcerer:15,warlock:16,wizard:15};
export const REGULATION_HP_BONUS=Object.freeze({class:'fighter',minimumLevel:5,maximumLevel:10,percent:5,pureClassOnly:true});
export const REGULATION_TERMS=[
  'Apenas nome, identidade, classes, níveis e classe inicial são lidos da ficha oficial. O Foundry não é alterado.',
  'Atributos: orçamento comum de 27 pontos, bônus +2/+1 e aumentos por nível de classe; limite 20. Multiclasse conserva cada classe e nível.',
  'Subclasses, espécies, talentos, itens mágicos, inventário, efeitos e magias oficiais são substituídos pelos pacotes publicados da Arena.',
  'PV comuns por nível, CA por classe, equipamento e munição próprios do torneio. Todos iniciam descansados.',
  'Guerreiro puro dos níveis 5–10 recebe +5% dos PV base, arredondados para baixo. Nenhuma multiclasse recebe esse bônus, mesmo com guerreiro dominante ou inicial.',
  'Controle incapacitante, morte instantânea, banimento e criaturas auxiliares ficam fora desta versão; magias vêm da lista fechada do pacote.',
  'A cura acumulada não ultrapassa 75% dos PV iniciais por duelo. Limite de 50 rodadas; empates aguardam nova tentativa.',
  'Fúria Implacável: no máximo uma tentativa por duelo, com salvaguarda de Constituição CD 10; recupera até 10% dos PV iniciais e usa o limite de cura.',
  'A chave tem classificação própria. Estes duelos não alteram o ranking oficial nem concedem moeda, XP, itens ou reputação.',
];
import {readFileSync} from 'node:fs';
