// Everything that runs a student's program, by name. Use services/code (index.js) instead of this file:
// it decides whether these run here or in the worker.
module.exports = {
  runJava: require("./javaRunner").runJava,
  runNative: require("./nativeCode").runNative,
  runSql: require("./sqlRunner").runSql,
  traceJava: require("./javaTracer").traceJava,
  traceJs: require("./jsTracer").traceJs,
  traceNative: require("./nativeCode").traceNative,
  tracePython: require("./pythonTracer").tracePython,
  traceSql: require("./sqlRunner").traceSql,
};
