# scripts/resume.sh
#!/bin/bash
# Scales everything back up

kubectl scale deployment prometheus-kube-prometheus-operator -n monitoring --replicas=1
kubectl scale statefulset prometheus-kube-prometheus-stack-prometheus -n monitoring --replicas=1
kubectl scale statefulset alertmanager-kube-prometheus-stack-alertmanager -n monitoring --replicas=1
kubectl scale deployment coroot -n coroot --replicas=1
kubectl scale deployment coroot-node-agent -n coroot --replicas=1
kubectl scale deployment kubevision-backend -n kubevision --replicas=1

# Wait for backend to be ready
kubectl wait --for=condition=Ready pod \
  -l app.kubernetes.io/name=kubevision-backend \
  -n kubevision --timeout=120s

echo "KubeVision resumed."
echo "Dashboard: http://$(curl -s ifconfig.me):3000"