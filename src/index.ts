import { Worker } from '@notionhq/workers'
const worker = new Worker()
export default worker
worker.customBlock('quizBuilder', {
  path: './blocks/hello-world', command: 'npx vite build', output: 'dist',
  name: 'Quiz Builder', description: 'Create quizzes and review workspace practice results.',
  icon: {type:'emoji',emoji:'📝'}, slashCommand:'quiz-builder', version:1,
  grants: [
    { action: 'page.read', resource: ['data_source:quizzes', 'data_source:results'] },
    { action: 'page.insert', resource: ['data_source:quizzes', 'data_source:results'] },
    { action: 'page.update', resource: 'data_source:quizzes' },
  ],
  dataSources: {
    quizzes: {name:'Quizzes', properties:{name:{name:'Name',type:'title'}, data:{name:'Quiz data',type:'rich_text'}, published:{name:'Published',type:'checkbox'}}},
    results: {name:'Results', properties:{name:{name:'Name',type:'title'}, quiz:{name:'Quiz ID',type:'rich_text'}, data:{name:'Response data',type:'rich_text'}, score:{name:'Score',type:'number'}, passed:{name:'Passed',type:'checkbox'}, submitted:{name:'Submitted',type:'date'}}},
  },
})
