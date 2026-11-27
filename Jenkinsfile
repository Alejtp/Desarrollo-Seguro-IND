// =====================================================================
//  Pipeline CI/CD de pnkSecurity (Evaluación 4)
//
//  Etapas: commit -> dependencias -> pruebas -> análisis -> compilación -> despliegue
//
//  Umbrales que BLOQUEAN la publicación (la etapa falla y no se despliega):
//   * Pruebas:   cualquier prueba fallida (son controles ASVS: tolerancia 0).
//   * ESLint:    cualquier hallazgo de nivel "error" (warnings se informan).
//   * npm audit: vulnerabilidades HIGH o CRITICAL en dependencias de producción
//                (backend y frontend). MODERATE/LOW se registran sin bloquear.
//   * gitleaks:  cualquier secreto detectado en el historial de Git.
//   * Bundle:    cualquier secreto o variable sensible dentro del build de React.
//
//  Identidad en AWS: rol de la instancia EC2 de Jenkins (LabRole), sin claves.
// =====================================================================
pipeline {
  agent any

  parameters {
    choice(name: 'AMBIENTE', choices: ['pruebas'], description: 'Ambiente de destino')
    booleanParam(name: 'DESPLEGAR', defaultValue: true, description: 'Desplegar si todos los controles pasan')
  }

  options {
    timestamps()
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '30'))
    timeout(time: 75, unit: 'MINUTES')
  }

  environment {
    AWS_DEFAULT_REGION = 'us-east-1'
    NPM_CONFIG_AUDIT = 'false'
    NPM_CONFIG_FUND = 'false'
    PG_CI = "pg-ci-${env.BUILD_NUMBER}"
  }

  stages {
    stage('1. Obtener commit') {
      steps {
        checkout scm
        script {
          env.VERSION = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
          env.VERSION_CORTA = env.VERSION.take(7)
          currentBuild.displayName = "#${env.BUILD_NUMBER} · ${env.VERSION_CORTA}"
          currentBuild.description = sh(script: 'git log -1 --pretty=%s', returnStdout: true).trim()
        }
        sh 'git log -1 --pretty="Commit %H%nAutor: %an%nFecha: %ad%nMensaje: %s"'
        sh 'mkdir -p reports'
      }
    }

    stage('2. Instalar dependencias') {
      parallel {
        stage('backend')  { steps { dir('backend')  { sh 'npm ci' } } }
        stage('frontend') { steps { dir('frontend') { sh 'npm ci' } } }
      }
    }

    stage('3. Pruebas') {
      steps {
        // PostgreSQL temporal y desechable solo para esta ejecución.
        sh '''
          docker run -d --rm --name "$PG_CI" --network ci \
            -e POSTGRES_USER=pnk -e POSTGRES_PASSWORD=ci-temporal -e POSTGRES_DB=pnk_test postgres:16-alpine
          for i in $(seq 1 30); do docker exec "$PG_CI" pg_isready -U pnk -d pnk_test && break; sleep 2; done
        '''
        dir('backend') {
          withEnv(["PGHOST=${env.PG_CI}", 'PGUSER=pnk', 'PGPASSWORD=ci-temporal', 'PGDATABASE=pnk_test']) {
            sh 'npm test'
          }
        }
      }
      post {
        always {
          sh 'docker rm -f "$PG_CI" || true'
          junit testResults: 'backend/reports/junit-backend.xml', allowEmptyResults: false
          archiveArtifacts artifacts: 'backend/reports/**', allowEmptyArchive: true
        }
      }
    }

    stage('4. Análisis de código y dependencias') {
      parallel {
        stage('SAST ESLint') {
          steps {
            dir('backend') {
              sh 'npx eslint src test -f json -o ../reports/eslint-backend.json || true'
              sh 'npx eslint src test'   // falla si hay errores
            }
          }
        }
        stage('npm audit') {
          steps {
            dir('backend') {
              sh 'npm audit --omit=dev --json > ../reports/npm-audit-backend.json || true'
              sh 'npm audit --omit=dev --audit-level=high'
            }
            dir('frontend') {
              sh 'npm audit --omit=dev --json > ../reports/npm-audit-frontend.json || true'
              sh 'npm audit --omit=dev --audit-level=high'
            }
          }
        }
        stage('Secretos en Git') {
          steps {
            sh '''
              docker run --rm --volumes-from jenkins -w "$WORKSPACE" --entrypoint sh zricethezav/gitleaks:v8.21.2 -c \
                "git config --global --add safe.directory '*' && gitleaks detect --source . --config .gitleaks.toml --redact --report-path reports/gitleaks.json"
            '''
          }
        }
      }
      post { always { archiveArtifacts artifacts: 'reports/**', allowEmptyArchive: true } }
    }

    stage('5. Compilación') {
      steps {
        dir('frontend') { sh 'npm run build' }
        // El paquete de React no debe contener credenciales ni nombres de variables secretas.
        sh '''
          if grep -rEn "AKIA[0-9A-Z]{16}|JWT_SECRET|PGPASSWORD|ADMIN_PASSWORD|PRIVATE KEY" frontend/dist; then
            echo "BLOQUEADO: el bundle de React contiene datos sensibles"; exit 1
          fi
          echo "Bundle de React sin secretos"
        '''
        sh 'docker build -f backend/Dockerfile --build-arg APP_VERSION="$VERSION" -t "pnk-backend:$VERSION_CORTA" .'
        sh 'docker build -t "pnk-frontend:$VERSION_CORTA" frontend'
      }
    }

    stage('6. Despliegue') {
      when {
        allOf {
          expression { params.DESPLEGAR }
          expression { (env.GIT_BRANCH ?: '').endsWith('alejandro') }
        }
      }
      steps {
        // El script versionado en Git recibe ambiente y versión, despliega y verifica.
        sh '''#!/bin/bash
          set -o pipefail
          ./scripts/desplegar.sh "$AMBIENTE" "$VERSION" 2>&1 | tee reports/despliegue.log
        '''
      }
      post { always { archiveArtifacts artifacts: 'reports/despliegue.log', allowEmptyArchive: true } }
    }
  }

  post {
    success { echo "PUBLICADO: versión ${env.VERSION} en ambiente ${params.AMBIENTE}" }
    failure { echo "BLOQUEADO: la versión ${env.VERSION} no se desplegó. Revise la etapa fallida y los reportes." }
    always  { sh 'docker image prune -f >/dev/null 2>&1 || true' }
  }
}
